<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/webpush.php';

// Helper to get JSON input
$rawInput = file_get_contents('php://input');
$input = json_decode($rawInput, true) ?? [];
$action = $_GET['action'] ?? $input['action'] ?? '';

// ----------------------------------------------------
// HELPER FUNCTIONS & SECURITY INFRASTRUCTURE
// ----------------------------------------------------

// Generate cryptographically secure random unique ID string
function generateId($prefix = '') {
    return $prefix . bin2hex(random_bytes(10));
}

// 8-character couple code from 32-char alphabet (excluding O/0, I/1)
function generateCoupleCode() {
    $alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    $len = strlen($alphabet);
    $code = '';
    for ($i = 0; $i < 8; $i++) {
        $code .= $alphabet[random_int(0, $len - 1)];
    }
    return $code;
}

// Extract client IP safely (only trust proxy forwarding headers from local/private reverse proxies)
function getClientIp() {
    $remoteAddr = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
    if (!filter_var($remoteAddr, FILTER_VALIDATE_IP)) {
        $remoteAddr = '127.0.0.1';
    }
    $isPrivateProxy = !filter_var($remoteAddr, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    if ($isPrivateProxy) {
        $forwarded = $_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
        if ($forwarded !== '') {
            $parts = explode(',', $forwarded);
            $candidate = trim($parts[0]);
            if (filter_var($candidate, FILTER_VALIDATE_IP)) {
                return $candidate;
            }
        }
    }
    return $remoteAddr;
}

// Rate Limiting helper: checks if currently blocked
function checkRateLimitGate($pdo, $key, $action, $maxAttempts = 5, $windowSeconds = 900) {
    $stmt = $pdo->prepare("SELECT * FROM rate_limits WHERE rate_key = ? AND action = ?");
    $stmt->execute([$key, $action]);
    $row = $stmt->fetch();
    if ($row) {
        $nowTs = time();
        if (!empty($row['blocked_until']) && strtotime($row['blocked_until']) > $nowTs) {
            http_response_code(429);
            echo json_encode([
                'status' => 'error',
                'message' => 'تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً پس از ۱۵ دقیقه دوباره امتحان کنید.'
            ]);
            exit();
        }
    }
}

// Rate Limiting helper: records failure and blocks after max attempts
function recordRateLimitFailure($pdo, $key, $action, $maxAttempts = 5, $windowSeconds = 900) {
    $now = date('Y-m-d H:i:s');
    $nowTs = time();
    $stmt = $pdo->prepare("SELECT * FROM rate_limits WHERE rate_key = ? AND action = ?");
    $stmt->execute([$key, $action]);
    $row = $stmt->fetch();

    if ($row) {
        $firstAttemptTs = strtotime($row['first_attempt']);
        if (($nowTs - $firstAttemptTs) > $windowSeconds) {
            // Window expired, reset to 1
            $u = $pdo->prepare("UPDATE rate_limits SET attempts = 1, first_attempt = ?, last_attempt = ?, blocked_until = NULL WHERE id = ?");
            $u->execute([$now, $now, $row['id']]);
        } else {
            $newAttempts = (int)$row['attempts'] + 1;
            $blockedUntil = null;
            if ($newAttempts >= $maxAttempts) {
                $blockedUntil = date('Y-m-d H:i:s', $nowTs + $windowSeconds);
            }
            $u = $pdo->prepare("UPDATE rate_limits SET attempts = ?, last_attempt = ?, blocked_until = ? WHERE id = ?");
            $u->execute([$newAttempts, $now, $blockedUntil, $row['id']]);
        }
    } else {
        $ins = $pdo->prepare("INSERT INTO rate_limits (rate_key, action, attempts, first_attempt, last_attempt) VALUES (?, ?, 1, ?, ?)");
        $ins->execute([$key, $action, $now, $now]);
    }
}

// Rate Limiting helper: resets counters on success
function resetRateLimit($pdo, $key, $action) {
    $stmt = $pdo->prepare("DELETE FROM rate_limits WHERE rate_key = ? AND action = ?");
    $stmt->execute([$key, $action]);
}

// Extract token from Authorization, X-Auth-Token headers, or fallback payload/query
function getBearerToken() {
    // 1. Authorization: Bearer <token>
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!$authHeader && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    }
    if ($authHeader && preg_match('/Bearer\s+([a-f0-9]{64})/i', $authHeader, $matches)) {
        return $matches[1];
    }

    // 2. X-Auth-Token fallback (essential on cPanel servers stripping Authorization)
    $xToken = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? $_SERVER['REDIRECT_HTTP_X_AUTH_TOKEN'] ?? '';
    if (!$xToken && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        $xToken = $headers['X-Auth-Token'] ?? $headers['x-auth-token'] ?? '';
    }
    if ($xToken && preg_match('/^[a-f0-9]{64}$/i', trim($xToken))) {
        return trim($xToken);
    }

    // 3. Body/Query _token fallback (immune to Apache internal rewrite header stripping)
    $payloadToken = $GLOBALS['input']['_token'] ?? $_GET['_token'] ?? '';
    if (is_string($payloadToken) && preg_match('/^[a-f0-9]{64}$/i', trim($payloadToken))) {
        return trim($payloadToken);
    }

    return null;
}

// Authenticate current user via sliding 30-day token
function currentUser($pdo) {
    static $cachedUser = null;
    static $evaluated = false;
    if ($evaluated) {
        return $cachedUser;
    }
    $evaluated = true;

    $rawToken = getBearerToken();
    if (!$rawToken) {
        return null;
    }

    $tokenHash = hash('sha256', $rawToken);
    $stmt = $pdo->prepare("SELECT * FROM auth_tokens WHERE token_hash = ? AND expiresAt > NOW()");
    $stmt->execute([$tokenHash]);
    $tokenRow = $stmt->fetch();

    if (!$tokenRow) {
        return null;
    }

    // Sliding expiration: extend for 30 more days on activity
    $uStmt = $pdo->prepare("UPDATE auth_tokens SET lastUsedAt = NOW(), expiresAt = DATE_ADD(NOW(), INTERVAL 30 DAY) WHERE token_hash = ?");
    $uStmt->execute([$tokenHash]);

    $uStmt = $pdo->prepare("SELECT * FROM users WHERE uid = ?");
    $uStmt->execute([$tokenRow['uid']]);
    $user = $uStmt->fetch();

    if ($user) {
        unset($user['passwordHash']);
        $cachedUser = $user;
        return $cachedUser;
    }

    return null;
}

// Enforce valid user session
function requireAuth($pdo) {
    $user = currentUser($pdo);
    if (!$user) {
        http_response_code(401);
        echo json_encode([
            'status' => 'error',
            'code' => 'UNAUTHORIZED',
            'message' => 'نشست شما معتبر نیست یا منقضی شده است. لطفاً وارد شوید.'
        ]);
        exit();
    }
    sanitizeUserForResponse($user);
    return $user;
}

// Sanitize user object for JSON client responses
function sanitizeUserForResponse(&$user) {
    if (!$user) return;
    unset($user['passwordHash']);
    $user['onboardingCompleted'] = !empty($user['onboardingCompleted']);
    if (!empty($user['onboardingHealthData']) && is_string($user['onboardingHealthData'])) {
        $decoded = json_decode($user['onboardingHealthData'], true);
        if ($decoded !== null) {
            $user['onboardingHealthData'] = $decoded;
        }
    }
    if (!empty($user['cheatSheet']) && is_string($user['cheatSheet'])) {
        $decodedCheat = json_decode($user['cheatSheet'], true);
        if ($decodedCheat !== null) {
            $user['cheatSheet'] = $decodedCheat;
        }
    }
    $user['spaceMode'] = !empty($user['spaceMode']);
}

// Automatically ensure users table has onboarding & gender columns
function ensureUserSchema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $colsStmt = $pdo->query("SHOW COLUMNS FROM `users`");
        $existingCols = $colsStmt ? $colsStmt->fetchAll(PDO::FETCH_COLUMN) : [];

        if (!in_array('gender', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `gender` varchar(16) DEFAULT 'female'");
        }
        if (!in_array('onboardingCompleted', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `onboardingCompleted` tinyint(1) NOT NULL DEFAULT 0");
        }
        if (!in_array('onboardingHealthData', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `onboardingHealthData` json DEFAULT NULL");
        }
    } catch (Exception $e) {
        error_log("User schema check notice: " . $e->getMessage());
    }
}

// Automatically ensure email OTP table exists
function ensureOtpSchema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `email_otps` (
              `id` INT AUTO_INCREMENT PRIMARY KEY,
              `email` VARCHAR(255) NOT NULL,
              `otp_code` VARCHAR(16) NOT NULL,
              `type` VARCHAR(32) NOT NULL,
              `payload` LONGTEXT DEFAULT NULL,
              `attempts` INT NOT NULL DEFAULT 0,
              `expiresAt` DATETIME NOT NULL,
              `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
              INDEX `idx_email_type` (`email`, `type`),
              INDEX `idx_expires` (`expiresAt`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    } catch (Exception $e) {
        error_log("OTP schema check notice: " . $e->getMessage());
    }
}

// Persian Responsive HTML Email Template matching Toghrool brand
function buildToghroolEmailTemplate($title, $heading, $bodyText, $otpCode) {
    $persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    $latinDigits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    $persianOtp = str_replace($latinDigits, $persianDigits, $otpCode);

    return '<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8">
  
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>' . htmlspecialchars($title, ENT_QUOTES, 'UTF-8') . '</title>
</head>
<body style="margin: 0; padding: 28px 14px; background-color: #FAF6EC; font-family: Tahoma, -apple-system, sans-serif; direction: rtl; text-align: right; color: #1B1B1A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 500px; margin: 0 auto; background: #FFFDF8; border-radius: 28px; border: 1px solid #E8E2D4; overflow: hidden; box-shadow: 0 10px 30px rgba(27,27,26,0.05);">
    <tr>
      <td style="background: linear-gradient(135deg, #F6C3E5 0%, #EC407A 100%); padding: 30px 24px; text-align: center;">
        <h1 style="margin: 0; color: #FFFFFF; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">طغرل | Toghrool</h1>
        <p style="margin: 6px 0 0; color: rgba(255,255,255,0.92); font-size: 13px;">همراه صمیمی لحظه‌ها و سلامت زوجین</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 32px 26px;">
        <h2 style="margin: 0 0 12px; font-size: 17px; color: #1B1B1A; font-weight: bold;">' . htmlspecialchars($heading, ENT_QUOTES, 'UTF-8') . '</h2>
        <p style="margin: 0 0 20px; font-size: 13px; line-height: 1.8; color: #78746B;">' . htmlspecialchars($bodyText, ENT_QUOTES, 'UTF-8') . '</p>
        
        <div style="background: #FAF6EC; border: 2px dashed #E8E2D4; border-radius: 20px; padding: 20px 14px; text-align: center; margin: 24px 0;">
          <span style="display: block; font-size: 12px; font-weight: bold; color: #78746B; margin-bottom: 8px;">کد تایید یک‌بار مصرف شما:</span>
          <span style="display: inline-block; font-size: 34px; font-weight: 900; letter-spacing: 12px; color: #1B1B1A; font-family: monospace, sans-serif; direction: ltr;">' . htmlspecialchars($otpCode, ENT_QUOTES, 'UTF-8') . '</span>
          <span style="display: block; font-size: 16px; font-weight: bold; color: #EC407A; margin-top: 6px;">(' . $persianOtp . ')</span>
        </div>

        <p style="margin: 0 0 10px; font-size: 12px; color: #9E9A8F; text-align: center;">این کد تا ۱۰ دقیقه دیگر معتبر است.</p>
        <p style="margin: 20px 0 0; font-size: 11px; color: #B5B0A4; border-top: 1px solid #F0EBE0; padding-top: 16px; line-height: 1.6; text-align: justify;">
          اگر شما این درخواست را در اپلیکیشن طغرل ثبت نکرده‌اید، این پیام را نادیده بگیرید. امنیت حساب و اطلاعات شما برای ما در اولویت است.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>';
}

// Deliver UTF-8 HTML Email via Mizbanfa Dedicated Mail Server (mail.mizbanfalocal.com:587)
function sendToghroolEmail($toEmail, $subject, $htmlContent) {
    $senderName = "طغرل | Toghrool";
    $fromEmail = "toghrool@amiralyeasy.ir";
    $smtpHost = "mail.mizbanfalocal.com";
    $smtpPort = 587;
    $smtpUser = "toghrool@amiralyeasy.ir";
    $smtpPass = '$6*4#AqC$Aq5Gb';

    $fp = @fsockopen($smtpHost, $smtpPort, $errno, $errstr, 8);
    if (!$fp) {
        error_log("Dedicated SMTP connection error ($errno): $errstr");
        return false;
    }

    $read = function() use ($fp) {
        $res = '';
        stream_set_timeout($fp, 6);
        while ($line = fgets($fp, 512)) {
            $res .= $line;
            if (isset($line[3]) && $line[3] === ' ') break;
        }
        return $res;
    };
    $write = function($cmd) use ($fp) {
        fwrite($fp, $cmd . "\r\n");
    };

    $read();
    $write('EHLO amiralyeasy.ir');
    $read();

    // Authenticate with dedicated Mizbanfa mail credentials
    $write('AUTH LOGIN');
    $read();
    $write(base64_encode($smtpUser));
    $read();
    $write(base64_encode($smtpPass));
    $authRes = $read();

    if (strpos($authRes, '235') === false) {
        error_log("Dedicated SMTP AUTH failed: " . trim($authRes));
        $write('QUIT');
        fclose($fp);
        return false;
    }

    $write("MAIL FROM:<{$fromEmail}>");
    $read();
    $write("RCPT TO:<{$toEmail}>");
    $rcptRes = $read();

    if (strpos($rcptRes, '250') === false) {
        $write('QUIT');
        fclose($fp);
        error_log("Dedicated SMTP RCPT rejected: " . trim($rcptRes));
        return false;
    }

    $write('DATA');
    $read();

    $encodedSubject = "=?UTF-8?B?" . base64_encode($subject) . "?=";
    $encodedSender = "=?UTF-8?B?" . base64_encode($senderName) . "?=";

    $headers = [
        "MIME-Version: 1.0",
        "Content-Type: text/html; charset=UTF-8",
        "From: {$encodedSender} <{$fromEmail}>",
        "Reply-To: {$fromEmail}",
        "To: <{$toEmail}>",
        "Date: " . date("r"),
        "Subject: {$encodedSubject}",
        "X-Mailer: Toghrool-Mail/2.0"
    ];

    $msg = implode("\r\n", $headers) . "\r\n\r\n" . $htmlContent . "\r\n.\r\n";
    fwrite($fp, $msg);
    $dataRes = $read();
    $write('QUIT');
    $read();
    fclose($fp);

    $success = (strpos($dataRes, '250') !== false);
    if (!$success) {
        error_log("Dedicated SMTP DATA failed: " . trim($dataRes));
    }
    return $success;
}

// Automatically ensure period tracker tables and columns exist (self-healing migration)
function ensurePeriodSchema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `couple_period_settings` (
              `coupleId` varchar(128) NOT NULL,
              `trackerOwnerUid` varchar(64) DEFAULT NULL,
              `cycleLength` int(11) DEFAULT 28,
              `periodLength` int(11) DEFAULT 5,
              `lastPeriodStartDate` varchar(32) DEFAULT NULL,
              `goalMode` varchar(32) DEFAULT 'track',
              `birthDate` varchar(32) DEFAULT '2000-01-01',
              `viewMode` varchar(32) DEFAULT 'circular',
              `updatedBy` varchar(64) DEFAULT NULL,
              `updatedAt` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              PRIMARY KEY (`coupleId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $colsStmt = $pdo->query("SHOW COLUMNS FROM `couple_period_settings`");
        $existingCols = $colsStmt ? $colsStmt->fetchAll(PDO::FETCH_COLUMN) : [];

        if (!in_array('trackerOwnerUid', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `couple_period_settings` ADD COLUMN `trackerOwnerUid` varchar(64) DEFAULT NULL");
        }
        if (!in_array('birthDate', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `couple_period_settings` ADD COLUMN `birthDate` varchar(32) DEFAULT '2000-01-01'");
        }
        if (!in_array('goalMode', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `couple_period_settings` ADD COLUMN `goalMode` varchar(32) DEFAULT 'track'");
        }
        if (!in_array('viewMode', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `couple_period_settings` ADD COLUMN `viewMode` varchar(32) DEFAULT 'circular'");
        }
        if (!in_array('updatedBy', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `couple_period_settings` ADD COLUMN `updatedBy` varchar(64) DEFAULT NULL");
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `period_sharing` (
              `coupleId` varchar(128) NOT NULL,
              `ownerUid` varchar(64) NOT NULL,
              `sharePhase` tinyint(1) NOT NULL DEFAULT 1,
              `shareNextPeriod` tinyint(1) NOT NULL DEFAULT 1,
              `shareFertileWindow` tinyint(1) NOT NULL DEFAULT 0,
              `shareFlow` tinyint(1) NOT NULL DEFAULT 0,
              `shareMood` tinyint(1) NOT NULL DEFAULT 0,
              `shareSymptoms` tinyint(1) NOT NULL DEFAULT 0,
              `shareSex` tinyint(1) NOT NULL DEFAULT 0,
              `shareTests` tinyint(1) NOT NULL DEFAULT 0,
              `shareNotes` tinyint(1) NOT NULL DEFAULT 0,
              `allowPartnerLogging` tinyint(1) NOT NULL DEFAULT 0,
              `updatedAt` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              PRIMARY KEY (`coupleId`),
              KEY `idx_owner` (`ownerUid`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $logColsStmt = $pdo->query("SHOW COLUMNS FROM `couple_period_logs`");
        $existingLogCols = $logColsStmt ? $logColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!empty($existingLogCols) && !in_array('sharePregnancyTestWithPartner', $existingLogCols, true)) {
            $pdo->exec("ALTER TABLE `couple_period_logs` ADD COLUMN `sharePregnancyTestWithPartner` tinyint(1) NOT NULL DEFAULT 0");
        }
    } catch (Exception $e) {
        error_log("Period schema check notice: " . $e->getMessage());
    }
}

function ensureMemoriesSchema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $colsStmt = $pdo->query("SHOW COLUMNS FROM `memories`");
        $existingCols = $colsStmt ? $colsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!empty($existingCols) && !in_array('rawImageUrl', $existingCols, true)) {
            $pdo->exec("ALTER TABLE `memories` ADD COLUMN `rawImageUrl` LONGTEXT DEFAULT NULL");
        }
    } catch (Exception $e) {
        error_log("Memories schema check notice: " . $e->getMessage());
    }
}

function ensurePhase1Schema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $uColsStmt = $pdo->query("SHOW COLUMNS FROM `users`");
        $uCols = $uColsStmt ? $uColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('batteryLevel', $uCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `batteryLevel` INT DEFAULT 80");
        }
        if (!in_array('needStatus', $uCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `needStatus` VARCHAR(128) DEFAULT 'calm'");
        }
        if (!in_array('needUpdatedAt', $uCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `needUpdatedAt` INT DEFAULT NULL");
        }

        $wColsStmt = $pdo->query("SHOW COLUMNS FROM `wishlist`");
        $wCols = $wColsStmt ? $wColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('budget', $wCols, true)) {
            $pdo->exec("ALTER TABLE `wishlist` ADD COLUMN `budget` VARCHAR(32) DEFAULT 'medium'");
        }
    } catch (Exception $e) {
        error_log("Phase1 schema check notice: " . $e->getMessage());
    }
}

function ensurePhase2Schema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `daily_answers` (
            `id` VARCHAR(64) PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `questionId` INT NOT NULL,
            `questionDate` VARCHAR(32) NOT NULL,
            `user1Uid` VARCHAR(64) NOT NULL,
            `user1Answer` TEXT DEFAULT NULL,
            `user1AnsweredAt` BIGINT DEFAULT NULL,
            `user2Uid` VARCHAR(64) DEFAULT NULL,
            `user2Answer` TEXT DEFAULT NULL,
            `user2AnsweredAt` BIGINT DEFAULT NULL,
            `isRevealed` TINYINT(1) DEFAULT 0,
            `createdAt` DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_couple_qdate` (`coupleId`, `questionDate`),
            INDEX `idx_couple` (`coupleId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $mColsStmt = $pdo->query("SHOW COLUMNS FROM `memories`");
        $mCols = $mColsStmt ? $mColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('isTimeCapsule', $mCols, true)) {
            $pdo->exec("ALTER TABLE `memories` ADD COLUMN `isTimeCapsule` TINYINT(1) DEFAULT 0");
        }
        if (!in_array('unlockDate', $mCols, true)) {
            $pdo->exec("ALTER TABLE `memories` ADD COLUMN `unlockDate` VARCHAR(32) DEFAULT NULL");
        }

        $uColsStmt = $pdo->query("SHOW COLUMNS FROM `users`");
        $uCols = $uColsStmt ? $uColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('cheatSheet', $uCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `cheatSheet` TEXT DEFAULT NULL");
        }
        if (!in_array('spaceMode', $uCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `spaceMode` TINYINT(1) DEFAULT 0");
        }
        if (!in_array('spaceModeUntil', $uCols, true)) {
            $pdo->exec("ALTER TABLE `users` ADD COLUMN `spaceModeUntil` BIGINT DEFAULT NULL");
        }

        $cColsStmt = $pdo->query("SHOW COLUMNS FROM `couples`");
        $cCols = $cColsStmt ? $cColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('relationshipStartDate', $cCols, true)) {
            $pdo->exec("ALTER TABLE `couples` ADD COLUMN `relationshipStartDate` VARCHAR(32) DEFAULT NULL");
        }
        if (!in_array('marriageDate', $cCols, true)) {
            $pdo->exec("ALTER TABLE `couples` ADD COLUMN `marriageDate` VARCHAR(32) DEFAULT NULL");
        }
    } catch (Exception $e) {
        error_log("Phase2 schema check notice: " . $e->getMessage());
    }
}

function ensureFinanceCoupleSchema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_finance_transactions` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `createdByUid` VARCHAR(64) NOT NULL,
            `createdByName` VARCHAR(255) NOT NULL,
            `paidByUid` VARCHAR(64) NOT NULL,
            `paidByName` VARCHAR(255) NOT NULL,
            `amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `category` VARCHAR(64) NOT NULL,
            `description` TEXT DEFAULT NULL,
            `date` VARCHAR(32) NOT NULL,
            `type` VARCHAR(24) NOT NULL DEFAULT 'expense',
            `splitMode` VARCHAR(24) NOT NULL DEFAULT 'equal',
            `payerSharePercent` INT(11) NOT NULL DEFAULT 50,
            `isSettled` TINYINT(1) NOT NULL DEFAULT 0,
            `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_couple_date` (`coupleId`, `date`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_saving_goals` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `title` VARCHAR(255) NOT NULL,
            `emoji` VARCHAR(16) NOT NULL DEFAULT '🐷',
            `colorTheme` VARCHAR(24) NOT NULL DEFAULT 'lavender',
            `targetAmount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `currentAmount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `targetDate` VARCHAR(32) DEFAULT NULL,
            `wishlistItemId` VARCHAR(64) DEFAULT NULL,
            `isCompleted` TINYINT(1) NOT NULL DEFAULT 0,
            `createdByUid` VARCHAR(64) NOT NULL,
            `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_couple_completed` (`coupleId`, `isCompleted`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_goal_contributions` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `goalId` VARCHAR(64) NOT NULL,
            `coupleId` VARCHAR(128) NOT NULL,
            `userId` VARCHAR(64) NOT NULL,
            `userName` VARCHAR(255) NOT NULL,
            `amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `note` VARCHAR(255) DEFAULT NULL,
            `date` VARCHAR(32) NOT NULL,
            `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_goal` (`goalId`),
            INDEX `idx_couple` (`coupleId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_recurring_bills` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `userId` VARCHAR(64) NOT NULL,
            `scope` VARCHAR(16) NOT NULL DEFAULT 'shared',
            `title` VARCHAR(255) NOT NULL,
            `category` VARCHAR(64) NOT NULL,
            `amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `dueDay` INT(11) NOT NULL DEFAULT 1,
            `paidMonths` JSON DEFAULT NULL,
            `isActive` TINYINT(1) NOT NULL DEFAULT 1,
            `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_couple_scope` (`coupleId`, `scope`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_finance_sharing` (
            `userId` VARCHAR(64) NOT NULL PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `shareNetSavings` TINYINT(1) NOT NULL DEFAULT 0,
            `shareMonthlyBudgetPct` TINYINT(1) NOT NULL DEFAULT 0,
            `sharePersonalIncome` TINYINT(1) NOT NULL DEFAULT 0,
            `sharedMonthlyBudget` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `sharedCategoryBudgets` JSON DEFAULT NULL,
            `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX `idx_couple_sharing` (`coupleId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `finance_settings` (
            `userId` VARCHAR(64) NOT NULL PRIMARY KEY,
            `paydayDay` TINYINT(3) UNSIGNED NOT NULL DEFAULT 1,
            `paydayCalendar` VARCHAR(16) NOT NULL DEFAULT 'jalali',
            `incomeMode` VARCHAR(16) NOT NULL DEFAULT 'fixed',
            `fixedMonthlyIncome` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `lastBalanceAmount` DECIMAL(15,2) DEFAULT NULL,
            `lastBalanceDate` VARCHAR(32) DEFAULT NULL,
            `emergencyReserve` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `plannedMonthlySavings` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
            `digestEnabled` TINYINT(1) NOT NULL DEFAULT 1,
            `digestHour` TINYINT(3) UNSIGNED NOT NULL DEFAULT 21,
            `lastDigestDate` VARCHAR(16) DEFAULT NULL,
            `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `merchant_rules` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `userId` VARCHAR(64) NOT NULL,
            `coupleId` VARCHAR(128) DEFAULT NULL,
            `matchKeyHash` VARCHAR(64) NOT NULL,
            `matchDisplay` VARCHAR(64) NOT NULL,
            `label` VARCHAR(128) NOT NULL,
            `category` VARCHAR(64) NOT NULL,
            `defaultScope` VARCHAR(16) NOT NULL DEFAULT 'personal',
            `defaultSplitMode` VARCHAR(24) NOT NULL DEFAULT 'equal',
            `hitCount` INT(11) NOT NULL DEFAULT 1,
            `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_user_match` (`userId`, `matchKeyHash`),
            INDEX `idx_user_hits` (`userId`, `hitCount`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        // Additive, backwards-compatible columns on private_expenses
        $peColsStmt = $pdo->query("SHOW COLUMNS FROM `private_expenses`");
        $peCols = $peColsStmt ? $peColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('dedupeHash', $peCols, true)) {
            $pdo->exec("ALTER TABLE `private_expenses` ADD COLUMN `dedupeHash` VARCHAR(64) DEFAULT NULL");
        }
        if (!in_array('needsLabel', $peCols, true)) {
            $pdo->exec("ALTER TABLE `private_expenses` ADD COLUMN `needsLabel` TINYINT(1) NOT NULL DEFAULT 0");
        }
        if (!in_array('source', $peCols, true)) {
            $pdo->exec("ALTER TABLE `private_expenses` ADD COLUMN `source` VARCHAR(24) NOT NULL DEFAULT 'manual'");
        }
        $peIdxStmt = $pdo->query("SHOW INDEX FROM `private_expenses` WHERE Key_name = 'idx_user_dedupe'");
        if (!$peIdxStmt || !$peIdxStmt->fetch()) {
            $pdo->exec("ALTER TABLE `private_expenses` ADD INDEX `idx_user_dedupe` (`userId`, `dedupeHash`)");
        }

        // Additive, backwards-compatible columns on couple_finance_transactions
        $ctColsStmt = $pdo->query("SHOW COLUMNS FROM `couple_finance_transactions`");
        $ctCols = $ctColsStmt ? $ctColsStmt->fetchAll(PDO::FETCH_COLUMN) : [];
        if (!in_array('dedupeHash', $ctCols, true)) {
            $pdo->exec("ALTER TABLE `couple_finance_transactions` ADD COLUMN `dedupeHash` VARCHAR(64) DEFAULT NULL");
        }
        if (!in_array('needsLabel', $ctCols, true)) {
            $pdo->exec("ALTER TABLE `couple_finance_transactions` ADD COLUMN `needsLabel` TINYINT(1) NOT NULL DEFAULT 0");
        }
        if (!in_array('source', $ctCols, true)) {
            $pdo->exec("ALTER TABLE `couple_finance_transactions` ADD COLUMN `source` VARCHAR(24) NOT NULL DEFAULT 'manual'");
        }
        $ctIdxStmt = $pdo->query("SHOW INDEX FROM `couple_finance_transactions` WHERE Key_name = 'idx_couple_dedupe'");
        if (!$ctIdxStmt || !$ctIdxStmt->fetch()) {
            $pdo->exec("ALTER TABLE `couple_finance_transactions` ADD INDEX `idx_couple_dedupe` (`coupleId`, `dedupeHash`)");
        }
    } catch (Exception $e) {
        error_log("FinanceCouple schema check notice: " . $e->getMessage());
    }
}

// ----------------------------------------------------
// FINANCE SECURITY VALIDATION & SMART PLANNING HELPERS (PHP 7.4)
// ----------------------------------------------------
function isValidIsoDate($str) {
    if (!is_string($str) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', trim($str), $m)) {
        return false;
    }
    return checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}

function validateFinanceAmount($raw, $allowZero = false, $allowNegative = false, $max = 100000000000.0) {
    if ($raw === null || $raw === '' || is_bool($raw) || is_array($raw) || is_object($raw)) {
        return null;
    }
    if (is_string($raw)) {
        $raw = str_replace([',', '٬', ' ', "\u{200C}"], '', trim($raw));
    }
    if (!is_numeric($raw)) {
        return null;
    }
    $val = (float)$raw;
    if (!is_finite($val)) {
        return null;
    }
    if (!$allowNegative && $val < 0.0) {
        return null;
    }
    if (!$allowZero && $val == 0.0) {
        return null;
    }
    if (abs($val) > $max) {
        return null;
    }
    return round($val, 2);
}

function cleanFinanceText($str, $maxLen = 255) {
    if (!is_string($str)) {
        return '';
    }
    // Remove ASCII control characters (except spaces) and null bytes
    $cleaned = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $str);
    if ($cleaned === null) {
        $cleaned = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $str);
    }
    $cleaned = trim((string)$cleaned);
    if (function_exists('mb_substr')) {
        return mb_substr($cleaned, 0, $maxLen, 'UTF-8');
    }
    return substr($cleaned, 0, $maxLen);
}

function normalizeDedupeHash($raw) {
    if (!is_string($raw)) {
        return null;
    }
    $h = strtolower(trim($raw));
    return preg_match('/^[a-f0-9]{16,64}$/', $h) ? $h : null;
}

function normalizeFinanceSource($raw) {
    $allowed = ['manual', 'sms_paste', 'voice', 'balance_adjust', 'recurring'];
    $s = is_string($raw) ? trim($raw) : 'manual';
    return in_array($s, $allowed, true) ? $s : 'manual';
}

function computeMerchantKeyHash($userId, $rawKey) {
    $norm = cleanFinanceText($rawKey, 128);
    if ($norm === '') {
        return '';
    }
    if (function_exists('mb_strtolower')) {
        $norm = mb_strtolower($norm, 'UTF-8');
    } else {
        $norm = strtolower($norm);
    }
    $norm = preg_replace('/\s+/u', ' ', $norm);
    // Reject full card numbers (16 digits) before hashing; caller should pass masked/last-4 or short merchant key
    $digitsOnly = preg_replace('/\D/', '', $norm);
    if (strlen($digitsOnly) >= 12) {
        $norm = 'card_last4:' . substr($digitsOnly, -4);
    }
    $pepper = defined('TOGHROOL_RULE_PEPPER') ? TOGHROOL_RULE_PEPPER : ($userId . '::toghrool_mrule_v1');
    return hash_hmac('sha256', $norm, $pepper);
}

function getVerifiedCoupleMembers($pdo, $user) {
    $members = [
        $user['uid'] => $user['displayName'] ?: 'کاربر'
    ];
    $coupleId = $user['coupleId'] ?? '';
    if ($coupleId && $coupleId !== $user['uid']) {
        $stmt = $pdo->prepare("SELECT uid, displayName FROM users WHERE coupleId = ?");
        $stmt->execute([$coupleId]);
        while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
            $members[$row['uid']] = !empty($row['displayName']) ? $row['displayName'] : 'پارتنر';
        }
    }
    return $members;
}

function tgTehranTodayIso() {
    $tz = new DateTimeZone('Asia/Tehran');
    $dt = new DateTime('now', $tz);
    return $dt->format('Y-m-d');
}

function tgGregorianToJalali($gy, $gm, $gd) {
    $g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    $gy2 = ($gm > 2) ? ($gy + 1) : $gy;
    $days = 355666 + (365 * $gy) + (int)(($gy2 + 3) / 4) - (int)(($gy2 + 99) / 100) + (int)(($gy2 + 399) / 400) + $gd + $g_d_m[$gm - 1];
    $jy = -1595 + (33 * (int)($days / 12053));
    $days %= 12053;
    $jy += 4 * (int)($days / 1461);
    $days %= 1461;
    if ($days > 365) {
        $jy += (int)(($days - 1) / 365);
        $days = ($days - 1) % 365;
    }
    if ($days < 186) {
        $jm = 1 + (int)($days / 31);
        $jd = 1 + ($days % 31);
    } else {
        $jm = 7 + (int)(($days - 186) / 30);
        $jd = 1 + (($days - 186) % 30);
    }
    return [$jy, $jm, $jd];
}

function tgJalaliToGregorian($jy, $jm, $jd) {
    $jy += 1595;
    $days = -355668 + (365 * $jy) + ((int)($jy / 33) * 8) + (int)((($jy % 33) + 3) / 4) + $jd + (($jm < 7) ? (($jm - 1) * 31) : ((($jm - 7) * 30) + 186));
    $gy = 400 * (int)($days / 146097);
    $days %= 146097;
    if ($days > 36524) {
        $gy += 100 * (int)(--$days / 36524);
        $days %= 36524;
        if ($days >= 365) $days++;
    }
    $gy += 4 * (int)($days / 1461);
    $days %= 1461;
    if ($days > 365) {
        $gy += (int)(($days - 1) / 365);
        $days = ($days - 1) % 365;
    }
    $gd = $days + 1;
    $sal_a = [0, 31, (($gy % 4 === 0 && $gy % 100 !== 0) || ($gy % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    $gm = 0;
    for ($i = 0; $i < 13 && $gd > $sal_a[$i]; $i++) {
        $gd -= $sal_a[$i];
        $gm = $i + 1;
    }
    if ($gm === 0) $gm = 1;
    return [$gy, $gm, $gd];
}

function tgDaysInJalaliMonth($jy, $jm) {
    if ($jm <= 6) return 31;
    if ($jm <= 11) return 30;
    // Check whether Esfand 30 round-trips cleanly back to Esfand 30
    list($gy, $gm, $gd) = tgJalaliToGregorian($jy, 12, 30);
    list($jy2, $jm2, $jd2) = tgGregorianToJalali($gy, $gm, $gd);
    return ($jy2 === $jy && $jm2 === 12 && $jd2 === 30) ? 30 : 29;
}

function computePaydayCycle($paydayDay, $paydayCalendar, $todayIso = null) {
    if (!$todayIso || !isValidIsoDate($todayIso)) {
        $todayIso = tgTehranTodayIso();
    }
    $paydayDay = max(1, min(31, (int)$paydayDay));
    $cal = ($paydayCalendar === 'gregorian') ? 'gregorian' : 'jalali';

    list($gy, $gm, $gd) = array_map('intval', explode('-', $todayIso));

    if ($cal === 'jalali') {
        list($jy, $jm, $jd) = tgGregorianToJalali($gy, $gm, $gd);
        if ($jd >= $paydayDay || $jd >= tgDaysInJalaliMonth($jy, $jm) && $paydayDay > tgDaysInJalaliMonth($jy, $jm)) {
            $startJ = [$jy, $jm, min($paydayDay, tgDaysInJalaliMonth($jy, $jm))];
            $nextJm = $jm + 1;
            $nextJy = $jy;
            if ($nextJm > 12) { $nextJm = 1; $nextJy++; }
            $nextJ = [$nextJy, $nextJm, min($paydayDay, tgDaysInJalaliMonth($nextJy, $nextJm))];
        } else {
            $prevJm = $jm - 1;
            $prevJy = $jy;
            if ($prevJm < 1) { $prevJm = 12; $prevJy--; }
            $startJ = [$prevJy, $prevJm, min($paydayDay, tgDaysInJalaliMonth($prevJy, $prevJm))];
            $nextJ = [$jy, $jm, min($paydayDay, tgDaysInJalaliMonth($jy, $jm))];
        }
        list($sy, $sm, $sd) = tgJalaliToGregorian($startJ[0], $startJ[1], $startJ[2]);
        list($ny, $nm, $nd) = tgJalaliToGregorian($nextJ[0], $nextJ[1], $nextJ[2]);
        $startDt = new DateTime(sprintf('%04d-%02d-%02d', $sy, $sm, $sd), new DateTimeZone('UTC'));
        $nextDt = new DateTime(sprintf('%04d-%02d-%02d', $ny, $nm, $nd), new DateTimeZone('UTC'));
    } else {
        $utcTz = new DateTimeZone('UTC');
        $dimCurr = (int)(new DateTime(sprintf('%04d-%02d-01', $gy, $gm), $utcTz))->format('t');
        $effCurr = min($paydayDay, $dimCurr);
        if ($gd >= $effCurr) {
            $startDt = new DateTime(sprintf('%04d-%02d-%02d', $gy, $gm, $effCurr), $utcTz);
            $nm = $gm + 1;
            $ny = $gy;
            if ($nm > 12) { $nm = 1; $ny++; }
            $dimNext = (int)(new DateTime(sprintf('%04d-%02d-01', $ny, $nm), $utcTz))->format('t');
            $nextDt = new DateTime(sprintf('%04d-%02d-%02d', $ny, $nm, min($paydayDay, $dimNext)), $utcTz);
        } else {
            $pm = $gm - 1;
            $py = $gy;
            if ($pm < 1) { $pm = 12; $py--; }
            $dimPrev = (int)(new DateTime(sprintf('%04d-%02d-01', $py, $pm), $utcTz))->format('t');
            $startDt = new DateTime(sprintf('%04d-%02d-%02d', $py, $pm, min($paydayDay, $dimPrev)), $utcTz);
            $nextDt = new DateTime(sprintf('%04d-%02d-%02d', $gy, $gm, $effCurr), $utcTz);
        }
    }

    $endDt = clone $nextDt;
    $endDt->modify('-1 day');
    $todayDt = new DateTime($todayIso, new DateTimeZone('UTC'));

    $totalDays = max(1, (int)$startDt->diff($nextDt)->days);
    $elapsedDays = max(1, min($totalDays, (int)$startDt->diff($todayDt)->days + 1));
    $remainingDays = max(1, (int)$todayDt->diff($nextDt)->days);

    return [
        'calendar' => $cal,
        'paydayDay' => $paydayDay,
        'cycleStart' => $startDt->format('Y-m-d'),
        'cycleEnd' => $endDt->format('Y-m-d'),
        'nextPayday' => $nextDt->format('Y-m-d'),
        'totalDays' => $totalDays,
        'elapsedDays' => $elapsedDays,
        'remainingDays' => $remainingDays
    ];
}

function getOrInitFinanceSettings($pdo, $userId) {
    $stmt = $pdo->prepare("SELECT * FROM finance_settings WHERE userId = ? LIMIT 1");
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return [
            'userId' => $userId,
            'paydayDay' => 1,
            'paydayCalendar' => 'jalali',
            'incomeMode' => 'fixed',
            'fixedMonthlyIncome' => 0.0,
            'lastBalanceAmount' => null,
            'lastBalanceDate' => null,
            'emergencyReserve' => 0.0,
            'plannedMonthlySavings' => 0.0,
            'digestEnabled' => true,
            'digestHour' => 21,
            'lastDigestDate' => null
        ];
    }
    return [
        'userId' => $row['userId'],
        'paydayDay' => (int)$row['paydayDay'],
        'paydayCalendar' => ($row['paydayCalendar'] === 'gregorian') ? 'gregorian' : 'jalali',
        'incomeMode' => ($row['incomeMode'] === 'variable') ? 'variable' : 'fixed',
        'fixedMonthlyIncome' => (float)$row['fixedMonthlyIncome'],
        'lastBalanceAmount' => $row['lastBalanceAmount'] !== null ? (float)$row['lastBalanceAmount'] : null,
        'lastBalanceDate' => $row['lastBalanceDate'],
        'emergencyReserve' => (float)$row['emergencyReserve'],
        'plannedMonthlySavings' => (float)$row['plannedMonthlySavings'],
        'digestEnabled' => !empty($row['digestEnabled']),
        'digestHour' => (int)$row['digestHour'],
        'lastDigestDate' => $row['lastDigestDate']
    ];
}

function getCurrentUnpaidBillsBreakdown($pdo, $user, $todayIso) {
    $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : $user['uid'];
    list($gy, $gm, $gd) = array_map('intval', explode('-', $todayIso));
    list($jy, $jm, $jd) = tgGregorianToJalali($gy, $gm, $gd);
    $monthKeyGreg = sprintf('%04d-%02d', $gy, $gm);
    $monthKeyJalali = sprintf('%04d-%02d', $jy, $jm);

    $stmt = $pdo->prepare("SELECT * FROM couple_recurring_bills WHERE isActive = 1 AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal'))");
    $stmt->execute([$coupleId, $user['uid']]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $hasPartner = !empty($user['partnerUid']);
    $personalUnpaid = 0.0;
    $sharedUnpaidMyShare = 0.0;
    $dueSoonCount = 0;

    $dimJ = tgDaysInJalaliMonth($jy, $jm);
    while ($r = array_shift($rows)) {
        $paidMonths = !empty($r['paidMonths']) ? json_decode($r['paidMonths'], true) : [];
        if (!is_array($paidMonths)) $paidMonths = [];
        if (in_array($monthKeyGreg, $paidMonths, true) || in_array($monthKeyJalali, $paidMonths, true)) {
            continue;
        }
        $amt = (float)$r['amount'];
        if (($r['scope'] ?? 'shared') === 'personal') {
            $personalUnpaid += $amt;
        } else {
            $sharedUnpaidMyShare += $hasPartner ? ($amt * 0.5) : $amt;
        }
        $due = min($dimJ, max(1, (int)$r['dueDay']));
        $diff = ($due - $jd + $dimJ) % $dimJ;
        if ($diff >= 0 && $diff <= 3) {
            $dueSoonCount++;
        }
    }

    return [
        'personalUnpaid' => round($personalUnpaid, 2),
        'sharedUnpaidMyShare' => round($sharedUnpaidMyShare, 2),
        'totalUnpaid' => round($personalUnpaid + $sharedUnpaidMyShare, 2),
        'dueSoonCount' => $dueSoonCount
    ];
}

function computeGoalPacingList($pdo, $coupleId, $todayIso) {
    if (!$coupleId) return [];
    $gStmt = $pdo->prepare("SELECT * FROM couple_saving_goals WHERE coupleId = ? ORDER BY isCompleted ASC, createdAt DESC");
    $gStmt->execute([$coupleId]);
    $goals = $gStmt->fetchAll(PDO::FETCH_ASSOC);
    if (!$goals) return [];

    $sixtyDaysAgo = (new DateTime($todayIso, new DateTimeZone('UTC')))->modify('-60 days')->format('Y-m-d');
    $cStmt = $pdo->prepare("SELECT goalId, SUM(amount) AS totalRecent FROM couple_goal_contributions WHERE coupleId = ? AND date >= ? GROUP BY goalId");
    $cStmt->execute([$coupleId, $sixtyDaysAgo]);
    $recentMap = [];
    while ($cr = $cStmt->fetch(PDO::FETCH_ASSOC)) {
        $recentMap[$cr['goalId']] = max(0.0, (float)$cr['totalRecent']);
    }

    $todayDt = new DateTime($todayIso, new DateTimeZone('UTC'));
    $result = [];
    foreach ($goals as $g) {
        $targetAmt = (float)$g['targetAmount'];
        $currAmt = (float)$g['currentAmount'];
        $remaining = max(0.0, $targetAmt - $currAmt);
        $isCompleted = !empty($g['isCompleted']) || ($targetAmt > 0 && $currAmt >= $targetAmt);
        $recent60 = $recentMap[$g['id']] ?? 0.0;
        $recentPaceMonthly = round($recent60 / 2.0, 2);

        $daysLeft = null;
        $requiredPerWeek = null;
        $requiredPerMonth = null;
        $requiredPerPartnerWeekly = null;
        $status = 'no_target_date';

        if ($isCompleted) {
            $status = 'completed';
            $daysLeft = 0;
        } elseif (!empty($g['targetDate']) && isValidIsoDate($g['targetDate'])) {
            $tDt = new DateTime($g['targetDate'], new DateTimeZone('UTC'));
            $diffDays = (int)$todayDt->diff($tDt)->format('%r%a');
            $daysLeft = max(0, $diffDays);
            $effectiveDays = max(1, $diffDays);
            $requiredPerWeek = round($remaining / max(1.0, $effectiveDays / 7.0), 2);
            $requiredPerMonth = round($remaining / max(1.0, $effectiveDays / 30.0), 2);
            $requiredPerPartnerWeekly = round($requiredPerWeek / 2.0, 2);

            if ($diffDays <= 0 && $remaining > 0) {
                $status = 'overdue';
            } elseif ($recentPaceMonthly >= $requiredPerMonth * 0.95) {
                $status = 'on_track';
            } else {
                $status = 'behind';
            }
        }

        $result[] = [
            'id' => $g['id'],
            'title' => $g['title'],
            'emoji' => $g['emoji'],
            'targetAmount' => $targetAmt,
            'currentAmount' => $currAmt,
            'remainingAmount' => round($remaining, 2),
            'progressPct' => $targetAmt > 0 ? min(100, (int)round(($currAmt / $targetAmt) * 100)) : 0,
            'targetDate' => $g['targetDate'],
            'wishlistItemId' => $g['wishlistItemId'],
            'daysLeft' => $daysLeft,
            'requiredPerWeek' => $requiredPerWeek,
            'requiredPerMonth' => $requiredPerMonth,
            'requiredPerPartnerWeekly' => $requiredPerPartnerWeekly,
            'recentPaceMonthly' => $recentPaceMonthly,
            'status' => $status
        ];
    }
    return $result;
}

function ensureCoupleChatSchema($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;

    try {
        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_chat_messages` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `room` VARCHAR(80) NOT NULL DEFAULT 'couple',
            `senderUid` VARCHAR(64) NOT NULL,
            `senderName` VARCHAR(255) NOT NULL,
            `kind` VARCHAR(24) NOT NULL DEFAULT 'text',
            `text` TEXT DEFAULT NULL,
            `mediaUrl` VARCHAR(512) DEFAULT NULL,
            `voiceDuration` INT(11) DEFAULT NULL,
            `stickerId` VARCHAR(64) DEFAULT NULL,
            `replyToJson` JSON DEFAULT NULL,
            `forwardedFrom` VARCHAR(255) DEFAULT NULL,
            `reactionsJson` JSON DEFAULT NULL,
            `isEdited` TINYINT(1) NOT NULL DEFAULT 0,
            `readByPartner` TINYINT(1) NOT NULL DEFAULT 0,
            `isDeleted` TINYINT(1) NOT NULL DEFAULT 0,
            `createdAtMs` BIGINT(20) NOT NULL,
            `updatedAtMs` BIGINT(20) NOT NULL,
            INDEX `idx_couple_room_created` (`coupleId`, `room`, `createdAtMs`),
            INDEX `idx_couple_room_updated` (`coupleId`, `room`, `updatedAtMs`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS `couple_chat_meta` (
            `roomKey` VARCHAR(190) NOT NULL PRIMARY KEY,
            `coupleId` VARCHAR(128) NOT NULL,
            `pinnedMessageId` VARCHAR(64) DEFAULT NULL,
            `user1Uid` VARCHAR(64) DEFAULT NULL,
            `user1TypingAt` BIGINT(20) NOT NULL DEFAULT 0,
            `user2Uid` VARCHAR(64) DEFAULT NULL,
            `user2TypingAt` BIGINT(20) NOT NULL DEFAULT 0,
            `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX `idx_couple_meta` (`coupleId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    } catch (Exception $e) {
        error_log("CoupleChat schema check notice: " . $e->getMessage());
    }
}

function resolveCoupleChatRoom($coupleId, $myUid, $requestedRoom) {
    if ($requestedRoom === 'saved') {
        $dbRoom = 'saved_' . $myUid;
        return ['couple', $dbRoom, 'saved', $coupleId . '::' . $dbRoom];
    }
    return ['couple', 'couple', 'couple', $coupleId . '::couple'];
}

function formatCoupleChatMessage($row, $myUid, $clientRoom) {
    $reactionsList = [];
    if (!empty($row['reactionsJson'])) {
        $decodedMap = json_decode($row['reactionsJson'], true);
        if (is_array($decodedMap)) {
            foreach ($decodedMap as $emoji => $uids) {
                if (is_array($uids) && count($uids) > 0) {
                    $reactionsList[] = [
                        'emoji' => (string)$emoji,
                        'count' => count($uids),
                        'reactedByMe' => in_array($myUid, $uids, true)
                    ];
                }
            }
        }
    }

    $replyTo = null;
    if (!empty($row['replyToJson'])) {
        $decReply = json_decode($row['replyToJson'], true);
        if (is_array($decReply) && !empty($decReply['id'])) {
            $replyTo = [
                'id' => (string)$decReply['id'],
                'senderName' => (string)($decReply['senderName'] ?? ''),
                'text' => (string)($decReply['text'] ?? '')
            ];
        }
    }

    $readByPartner = !empty($row['readByPartner']);
    return [
        'id' => (string)$row['id'],
        'coupleId' => (string)$row['coupleId'],
        'room' => $clientRoom,
        'senderUid' => (string)$row['senderUid'],
        'senderName' => (string)$row['senderName'],
        'kind' => (string)$row['kind'],
        'text' => (string)($row['text'] ?? ''),
        'mediaUrl' => $row['mediaUrl'] ?? null,
        'voiceDuration' => isset($row['voiceDuration']) && $row['voiceDuration'] !== null ? (int)$row['voiceDuration'] : null,
        'stickerId' => $row['stickerId'] ?? null,
        'replyTo' => $replyTo,
        'forwardedFrom' => $row['forwardedFrom'] ?? null,
        'reactions' => $reactionsList,
        'isEdited' => !empty($row['isEdited']),
        'readByPartner' => $readByPartner,
        'isDeleted' => !empty($row['isDeleted']),
        'status' => $readByPartner ? 'read' : 'sent',
        'createdAtMs' => (int)$row['createdAtMs'],
        'updatedAtMs' => (int)$row['updatedAtMs']
    ];
}

function requirePeriodTarget($pdo) {
    global $input;
    ensurePeriodSchema($pdo);
    $user = requireAuth($pdo);
    $targetId = !empty($user['coupleId']) ? $user['coupleId'] : $user['uid'];

    $requestedCoupleId = trim($_GET['coupleId'] ?? $input['coupleId'] ?? '');
    if ($requestedCoupleId !== '' && !empty($user['coupleId']) && $requestedCoupleId !== $user['coupleId']) {
        http_response_code(403);
        echo json_encode([
            'status' => 'error',
            'code' => 'FORBIDDEN_COUPLE',
            'message' => 'شما دسترسی به اطلاعات زوج دیگر را ندارید.'
        ]);
        exit();
    }

    return [$user, $targetId];
}

// Enforce paired couple membership (supports solo mode fallback to uid)
function requireCoupleMember($pdo) {
    global $input;
    $user = requireAuth($pdo);
    $targetCoupleId = !empty($user['coupleId']) ? $user['coupleId'] : $user['uid'];

    // Verify client did not attempt to forge another couple's ID
    $requestedCoupleId = trim($_GET['coupleId'] ?? $input['coupleId'] ?? '');
    if ($requestedCoupleId !== '' && $requestedCoupleId !== $targetCoupleId && !empty($user['coupleId']) && $requestedCoupleId !== $user['coupleId']) {
        http_response_code(403);
        echo json_encode([
            'status' => 'error',
            'code' => 'FORBIDDEN_COUPLE',
            'message' => 'شما دسترسی به اطلاعات زوج دیگر را ندارید.'
        ]);
        exit();
    }

    $user['coupleId'] = $targetCoupleId;
    return $user;
}

// ----------------------------------------------------
// API ACTIONS ROUTING
// ----------------------------------------------------

switch ($action) {
    // ----------------------------------------------------
    // AUTHENTICATION & SESSIONS
    // ----------------------------------------------------
    case 'send_signup_otp':
        ensureOtpSchema($pdo);
        ensureUserSchema($pdo);

        $email = strtolower(trim($input['email'] ?? ''));
        $password = (string)($input['password'] ?? '');
        $displayName = trim($input['displayName'] ?? '');
        $gender = trim($input['gender'] ?? 'female');
        if (!in_array($gender, ['female', 'male'], true)) {
            $gender = 'female';
        }

        if (!$email || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً یک آدرس ایمیل معتبر وارد کنید.']);
            exit();
        }

        if (!$displayName) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً نام یا لقب خود را وارد کنید.']);
            exit();
        }

        if (strlen($password) < 6) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'رمز عبور باید حداقل ۶ کاراکتر باشد.']);
            exit();
        }

        // Check if email already registered
        $stmt = $pdo->prepare("SELECT uid FROM users WHERE email = ?");
        $stmt->execute([$email]);
        if ($stmt->fetch()) {
            http_response_code(409);
            echo json_encode(['status' => 'error', 'message' => 'این ایمیل قبلاً ثبت‌نام کرده است. لطفاً وارد شوید.']);
            exit();
        }

        // Rate-limit: 5 OTP sends per 10 minutes per IP/email
        $clientIp = getClientIp();
        $rateKey = md5($clientIp . '|' . $email);
        checkRateLimitGate($pdo, $rateKey, 'otp_signup', 5, 600);

        // Generate 5-digit numeric OTP code
        $otpCode = (string)random_int(10000, 99999);
        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $payload = json_encode([
            'displayName' => $displayName,
            'passwordHash' => $passwordHash,
            'gender' => $gender
        ], JSON_UNESCAPED_UNICODE);

        // Delete any previous pending signup OTPs for this email
        $delStmt = $pdo->prepare("DELETE FROM email_otps WHERE email = ? AND type = 'signup'");
        $delStmt->execute([$email]);

        // Insert new OTP with 10 minutes expiry
        $insStmt = $pdo->prepare("INSERT INTO email_otps (email, otp_code, type, payload, attempts, expiresAt) VALUES (?, ?, 'signup', ?, 0, DATE_ADD(NOW(), INTERVAL 10 MINUTE))");
        $insStmt->execute([$email, $otpCode, $payload]);

        // Send email with brand template
        $subject = "کد تایید ثبت‌نام طغرل: {$otpCode}";
        $html = buildToghroolEmailTemplate(
            "کد تایید ثبت‌نام",
            "{$displayName} عزیز، خوش آمدید!",
            "برای تایید هویت و تکمیل ثبت‌نام حساب خود در اپلیکیشن طغرل، کد تایید زیر را در برنامه وارد کنید:",
            $otpCode
        );

        $sent = sendToghroolEmail($email, $subject, $html);
        if (!$sent) {
            error_log("Failed to send signup OTP email to {$email}");
            http_response_code(500);
            echo json_encode([
                'status' => 'error',
                'message' => 'خطا در ارسال ایمیل تایید. لطفاً آدرس ایمیل را بررسی کرده و چند دقیقه دیگر تلاش کنید.'
            ]);
            exit();
        }

        recordRateLimitFailure($pdo, $rateKey, 'otp_signup', 5, 600);

        echo json_encode([
            'status' => 'success',
            'message' => "کد تایید ۵ رقمی به ایمیل {$email} ارسال شد.",
            'email' => $email
        ]);
        break;

    case 'verify_signup_otp':
        ensureOtpSchema($pdo);
        ensureUserSchema($pdo);

        $email = strtolower(trim($input['email'] ?? ''));
        $otpCode = trim((string)($input['otp_code'] ?? ''));

        if (!$email || !$otpCode) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً ایمیل و کد تایید را وارد کنید.']);
            exit();
        }

        // Look for active OTP
        $stmt = $pdo->prepare("SELECT * FROM email_otps WHERE email = ? AND type = 'signup' AND expiresAt > NOW() ORDER BY id DESC LIMIT 1");
        $stmt->execute([$email]);
        $otpRow = $stmt->fetch();

        if (!$otpRow) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'کد تایید منقضی شده یا درخواستی یافت نشد. لطفاً کد جدید دریافت کنید.']);
            exit();
        }

        if ($otpRow['attempts'] >= 5) {
            $del = $pdo->prepare("DELETE FROM email_otps WHERE id = ?");
            $del->execute([$otpRow['id']]);
            http_response_code(429);
            echo json_encode(['status' => 'error', 'message' => 'تعداد دفعات اشتباه بیش از حد مجاز بود. لطفاً کد جدید دریافت کنید.']);
            exit();
        }

        if (trim($otpRow['otp_code']) !== $otpCode) {
            $up = $pdo->prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?");
            $up->execute([$otpRow['id']]);
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'کد تایید وارد شده نادرست است.']);
            exit();
        }

        // Valid code! Extract payload and create account
        $payload = json_decode($otpRow['payload'] ?? '{}', true) ?: [];
        $displayName = $payload['displayName'] ?? 'کاربر طغرل';
        $passwordHash = $payload['passwordHash'] ?? '';
        $gender = $payload['gender'] ?? 'female';
        $onboardingCompleted = ($gender === 'male') ? 1 : 0;

        // Check if email already exists
        $cStmt = $pdo->prepare("SELECT uid FROM users WHERE email = ?");
        $cStmt->execute([$email]);
        if ($cStmt->fetch()) {
            http_response_code(409);
            echo json_encode(['status' => 'error', 'message' => 'این ایمیل قبلاً ثبت‌نام کرده است.']);
            exit();
        }

        $uid = generateId('usr_');
        $coupleCode = generateCoupleCode();

        $iStmt = $pdo->prepare("INSERT INTO users (uid, email, displayName, coupleCode, passwordHash, gender, onboardingCompleted) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $iStmt->execute([$uid, $email, $displayName, $coupleCode, $passwordHash, $gender, $onboardingCompleted]);

        // Clean up used OTP
        $del = $pdo->prepare("DELETE FROM email_otps WHERE email = ? AND type = 'signup'");
        $del->execute([$email]);

        // Issue auth token
        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $tStmt = $pdo->prepare("INSERT INTO auth_tokens (token_hash, uid, createdAt, expiresAt, lastUsedAt) VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())");
        $tStmt->execute([$tokenHash, $uid]);

        $uStmt = $pdo->prepare("SELECT * FROM users WHERE uid = ?");
        $uStmt->execute([$uid]);
        $user = $uStmt->fetch();
        sanitizeUserForResponse($user);

        echo json_encode([
            'status' => 'success',
            'message' => 'حساب کاربری شما با موفقیت ایجاد شد.',
            'token' => $rawToken,
            'user' => $user
        ]);
        break;

    case 'send_forgot_otp':
        ensureOtpSchema($pdo);
        $email = strtolower(trim($input['email'] ?? ''));

        if (!$email || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً یک آدرس ایمیل معتبر وارد کنید.']);
            exit();
        }

        // Check if user exists
        $stmt = $pdo->prepare("SELECT uid, displayName FROM users WHERE email = ?");
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if (!$user) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'کاربری با این ایمیل در سامانه طغرل یافت نشد.']);
            exit();
        }

        // Rate-limit: 5 forgot requests per 10 minutes
        $clientIp = getClientIp();
        $rateKey = md5($clientIp . '|' . $email);
        checkRateLimitGate($pdo, $rateKey, 'otp_forgot', 5, 600);

        $otpCode = (string)random_int(10000, 99999);

        $delStmt = $pdo->prepare("DELETE FROM email_otps WHERE email = ? AND type = 'forgot_password'");
        $delStmt->execute([$email]);

        $insStmt = $pdo->prepare("INSERT INTO email_otps (email, otp_code, type, payload, attempts, expiresAt) VALUES (?, ?, 'forgot_password', NULL, 0, DATE_ADD(NOW(), INTERVAL 10 MINUTE))");
        $insStmt->execute([$email, $otpCode]);

        $subject = "کد بازیابی رمز عبور طغرل: {$otpCode}";
        $html = buildToghroolEmailTemplate(
            "بازیابی رمز عبور",
            "{$user['displayName']} عزیز،",
            "درخواستی برای بازیابی و تغییر رمز عبور حساب شما در اپلیکیشن طغرل ثبت شده است. از کد تایید زیر برای تنظیم رمز عبور جدید استفاده کنید:",
            $otpCode
        );

        $sent = sendToghroolEmail($email, $subject, $html);
        if (!$sent) {
            error_log("Failed to send forgot password email to {$email}");
            http_response_code(500);
            echo json_encode([
                'status' => 'error',
                'message' => 'ارسال ایمیل بازیابی با خطا مواجه شد. لطفاً چند دقیقه دیگر مجدداً تلاش نمایید.'
            ]);
            exit();
        }

        recordRateLimitFailure($pdo, $rateKey, 'otp_forgot', 5, 600);

        echo json_encode([
            'status' => 'success',
            'message' => "کد بازیابی ۵ رقمی به ایمیل {$email} ارسال شد.",
            'email' => $email
        ]);
        break;

    case 'reset_password_with_otp':
        ensureOtpSchema($pdo);
        $email = strtolower(trim($input['email'] ?? ''));
        $otpCode = trim((string)($input['otp_code'] ?? ''));
        $newPassword = (string)($input['newPassword'] ?? '');

        if (!$email || !$otpCode || !$newPassword) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً کد تایید و رمز عبور جدید را وارد کنید.']);
            exit();
        }

        if (strlen($newPassword) < 6) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'رمز عبور جدید باید حداقل ۶ کاراکتر باشد.']);
            exit();
        }

        // Verify OTP
        $stmt = $pdo->prepare("SELECT * FROM email_otps WHERE email = ? AND type = 'forgot_password' AND expiresAt > NOW() ORDER BY id DESC LIMIT 1");
        $stmt->execute([$email]);
        $otpRow = $stmt->fetch();

        if (!$otpRow) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'کد بازیابی منقضی شده یا درخواستی یافت نشد. لطفاً کد جدید دریافت کنید.']);
            exit();
        }

        if ($otpRow['attempts'] >= 5) {
            $del = $pdo->prepare("DELETE FROM email_otps WHERE id = ?");
            $del->execute([$otpRow['id']]);
            http_response_code(429);
            echo json_encode(['status' => 'error', 'message' => 'تعداد دفعات اشتباه بیش از حد مجاز بود. لطفاً مجدداً کد دریافت کنید.']);
            exit();
        }

        if (trim($otpRow['otp_code']) !== $otpCode) {
            $up = $pdo->prepare("UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?");
            $up->execute([$otpRow['id']]);
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'کد بازیابی وارد شده نادرست است.']);
            exit();
        }

        // Valid! Update password
        $newHash = password_hash($newPassword, PASSWORD_DEFAULT);
        $uStmt = $pdo->prepare("UPDATE users SET passwordHash = ? WHERE email = ?");
        $uStmt->execute([$newHash, $email]);

        // Delete OTP
        $del = $pdo->prepare("DELETE FROM email_otps WHERE email = ? AND type = 'forgot_password'");
        $del->execute([$email]);

        // Clear login rate limits for this email
        $clientIp = getClientIp();
        $rateKey = md5($clientIp . '|' . $email);
        resetRateLimit($pdo, $rateKey, 'login');

        // Issue new session token so user is automatically logged in
        $uStmt = $pdo->prepare("SELECT * FROM users WHERE email = ?");
        $uStmt->execute([$email]);
        $user = $uStmt->fetch();
        sanitizeUserForResponse($user);

        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $tStmt = $pdo->prepare("INSERT INTO auth_tokens (token_hash, uid, createdAt, expiresAt, lastUsedAt) VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())");
        $tStmt->execute([$tokenHash, $user['uid']]);

        echo json_encode([
            'status' => 'success',
            'message' => 'رمز عبور شما با موفقیت تغییر کرد.',
            'token' => $rawToken,
            'user' => $user
        ]);
        break;
    case 'register':
        ensureUserSchema($pdo);
        $email = strtolower(trim($input['email'] ?? ''));
        $password = (string)($input['password'] ?? '');
        $displayName = trim($input['displayName'] ?? '');
        $gender = trim($input['gender'] ?? 'female');
        if (!in_array($gender, ['female', 'male'], true)) {
            $gender = 'female';
        }
        $onboardingCompleted = ($gender === 'male') ? 1 : 0;

        if (!$email || !$password || !$displayName) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً تمامی فیلدها را پر کنید.']);
            exit();
        }

        if (strlen($password) < 6) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'رمز عبور باید حداقل ۶ کاراکتر باشد.']);
            exit();
        }

        // Check if email already registered
        $stmt = $pdo->prepare("SELECT uid FROM users WHERE email = ?");
        $stmt->execute([$email]);
        if ($stmt->fetch()) {
            http_response_code(409);
            echo json_encode(['status' => 'error', 'message' => 'این ایمیل قبلاً ثبت نام کرده است.']);
            exit();
        }

        $uid = generateId('usr_');
        $coupleCode = generateCoupleCode();
        $passwordHash = password_hash($password, PASSWORD_DEFAULT);

        $stmt = $pdo->prepare("INSERT INTO users (uid, email, displayName, coupleCode, passwordHash, gender, onboardingCompleted) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([$uid, $email, $displayName, $coupleCode, $passwordHash, $gender, $onboardingCompleted]);

        // Generate 32-byte (64 hex char) random raw token & store sha256
        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $tStmt = $pdo->prepare("INSERT INTO auth_tokens (token_hash, uid, createdAt, expiresAt, lastUsedAt) VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())");
        $tStmt->execute([$tokenHash, $uid]);

        $stmt = $pdo->prepare("SELECT * FROM users WHERE uid = ?");
        $stmt->execute([$uid]);
        $user = $stmt->fetch();
        sanitizeUserForResponse($user);

        echo json_encode([
            'status' => 'success',
            'token' => $rawToken,
            'user' => $user
        ]);
        break;

    case 'login':
        $email = strtolower(trim($input['email'] ?? ''));
        $password = (string)($input['password'] ?? '');

        if (!$email || !$password) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لطفاً ایمیل و رمز عبور را وارد کنید.']);
            exit();
        }

        // Rate limit: 5 failed attempts per 15 minutes by IP + email
        $clientIp = getClientIp();
        $rateKey = md5($clientIp . '|' . $email);
        checkRateLimitGate($pdo, $rateKey, 'login', 5, 900);

        $stmt = $pdo->prepare("SELECT * FROM users WHERE email = ?");
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        $passwordMatches = false;
        $needsRehash = false;

        if ($user && !empty($user['passwordHash'])) {
            $storedHash = (string)$user['passwordHash'];
            $isModernBcrypt = (strpos($storedHash, '$2y$') === 0 || strpos($storedHash, '$argon2') === 0);

            if ($isModernBcrypt) {
                // Hardened check: never accept hash itself as password
                if ($password !== $storedHash && password_verify($password, $storedHash)) {
                    $passwordMatches = true;
                }
            } else {
                // Legacy plaintext hash comparison
                if (hash_equals($storedHash, $password)) {
                    $passwordMatches = true;
                    $needsRehash = true;
                }
            }
        }

        if (!$user || !$passwordMatches) {
            recordRateLimitFailure($pdo, $rateKey, 'login', 5, 900);
            http_response_code(401);
            echo json_encode(['status' => 'error', 'message' => 'ایمیل یا رمز عبور اشتباه است.']);
            exit();
        }

        // Successful authentication: clear rate limits
        resetRateLimit($pdo, $rateKey, 'login');

        // Immediately migrate legacy plaintext to modern password_hash
        if ($needsRehash) {
            $newHash = password_hash($password, PASSWORD_DEFAULT);
            $uStmt = $pdo->prepare("UPDATE users SET passwordHash = ? WHERE uid = ?");
            $uStmt->execute([$newHash, $user['uid']]);
        }

        // Issue new sliding session token
        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $tStmt = $pdo->prepare("INSERT INTO auth_tokens (token_hash, uid, createdAt, expiresAt, lastUsedAt) VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())");
        $tStmt->execute([$tokenHash, $user['uid']]);

        unset($user['passwordHash']);
        sanitizeUserForResponse($user);
        echo json_encode([
            'status' => 'success',
            'token' => $rawToken,
            'user' => $user
        ]);
        break;

    case 'logout':
        $rawToken = getBearerToken();
        if ($rawToken) {
            $tokenHash = hash('sha256', $rawToken);
            $stmt = $pdo->prepare("DELETE FROM auth_tokens WHERE token_hash = ?");
            $stmt->execute([$tokenHash]);
        }
        echo json_encode(['status' => 'success', 'message' => 'خروج با موفقیت انجام شد.']);
        break;

    case 'demoLogin':
        $enableDemo = getenv('ENABLE_DEMO_LOGIN') === 'true' || (defined('ENABLE_DEMO_LOGIN') && ENABLE_DEMO_LOGIN === true);
        if (!$enableDemo) {
            http_response_code(403);
            echo json_encode(['status' => 'error', 'message' => 'ورود دمو غیرفعال است.']);
            exit();
        }

        $partnerNumber = (int)($input['partnerNumber'] ?? 1);
        $demoEmail1 = "demo_partner1@wishlist.com";
        $demoEmail2 = "demo_partner2@wishlist.com";
        $uid1 = "demo_user_p1";
        $uid2 = "demo_user_p2";
        $coupleId = "couple_demo_user_p1_demo_user_p2";

        try {
            $stmt = $pdo->prepare("SELECT uid FROM users WHERE uid = ?");
            $stmt->execute([$uid1]);
            if (!$stmt->fetch()) {
                $stmt = $pdo->prepare("INSERT INTO users (uid, email, displayName, coupleCode, partnerEmail, partnerUid, coupleId, passwordHash, gender) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'male')");
                $stmt->execute([$uid1, $demoEmail1, "امیر", "AMIR01", $demoEmail2, $uid2, $coupleId, password_hash("demo_password123", PASSWORD_DEFAULT)]);
            }

            $stmt = $pdo->prepare("SELECT uid FROM users WHERE uid = ?");
            $stmt->execute([$uid2]);
            if (!$stmt->fetch()) {
                $stmt = $pdo->prepare("INSERT INTO users (uid, email, displayName, coupleCode, partnerEmail, partnerUid, coupleId, passwordHash, gender) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'female')");
                $stmt->execute([$uid2, $demoEmail2, "سارا", "SARA02", $demoEmail1, $uid1, $coupleId, password_hash("demo_password123", PASSWORD_DEFAULT)]);
            }

            $targetUid = $partnerNumber === 1 ? $uid1 : $uid2;
            $rawToken = bin2hex(random_bytes(32));
            $tokenHash = hash('sha256', $rawToken);
            $pdo->prepare("INSERT INTO auth_tokens (token_hash, uid, createdAt, expiresAt, lastUsedAt) VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 30 DAY), NOW())")
                ->execute([$tokenHash, $targetUid]);

            $stmt = $pdo->prepare("SELECT uid, email, displayName, coupleCode, partnerEmail, partnerUid, coupleId, photoURL, gender FROM users WHERE uid = ?");
            $stmt->execute([$targetUid]);
            $user = $stmt->fetch();

            echo json_encode(['status' => 'success', 'token' => $rawToken, 'user' => $user]);
        } catch (Exception $e) {
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'خطا در ورود دمو.']);
        }
        break;

    // ----------------------------------------------------
    // USER PROFILE (TOKEN IDENTITY ONLY)
    // ----------------------------------------------------
    case 'getUser':
        ensurePhase1Schema($pdo);
        ensurePhase2Schema($pdo);
        $user = requireAuth($pdo);

        if (empty($user['coupleCode'])) {
            $user['coupleCode'] = generateCoupleCode();
            $upCodeStmt = $pdo->prepare("UPDATE users SET coupleCode = ? WHERE uid = ?");
            $upCodeStmt->execute([$user['coupleCode'], $user['uid']]);
        }

        // Partner data sanitized: NO partner email exposed!
        $partnerData = null;
        if (!empty($user['partnerUid'])) {
            $pStmt = $pdo->prepare("SELECT uid, displayName, photoURL, isOnline, lastActiveAt, gender, batteryLevel, needStatus, needUpdatedAt, cheatSheet, spaceMode, spaceModeUntil FROM users WHERE uid = ?");
            $pStmt->execute([$user['partnerUid']]);
            $partnerRow = $pStmt->fetch();
            if ($partnerRow) {
                $isRecent = (time() - ((int)($partnerRow['lastActiveAt'] ?? 0))) < 60;
                $decodedPartnerCheat = !empty($partnerRow['cheatSheet']) ? json_decode($partnerRow['cheatSheet'], true) : null;
                $partnerData = [
                    'uid' => $partnerRow['uid'],
                    'displayName' => $partnerRow['displayName'],
                    'photoURL' => $partnerRow['photoURL'],
                    'isOnline' => $isRecent ? 1 : 0,
                    'lastActiveAt' => $partnerRow['lastActiveAt'],
                    'gender' => $partnerRow['gender'] ?? 'female',
                    'batteryLevel' => (int)($partnerRow['batteryLevel'] ?? 80),
                    'needStatus' => $partnerRow['needStatus'] ?? 'calm',
                    'needUpdatedAt' => $partnerRow['needUpdatedAt'] ? (int)$partnerRow['needUpdatedAt'] : null,
                    'cheatSheet' => $decodedPartnerCheat,
                    'spaceMode' => !empty($partnerRow['spaceMode']),
                    'spaceModeUntil' => $partnerRow['spaceModeUntil'] ? (int)$partnerRow['spaceModeUntil'] : null
                ];
            }
        }

        $user['batteryLevel'] = (int)($user['batteryLevel'] ?? 80);
        $user['needStatus'] = $user['needStatus'] ?? 'calm';
        $user['needUpdatedAt'] = $user['needUpdatedAt'] ? (int)$user['needUpdatedAt'] : null;
        $user['cheatSheet'] = !empty($user['cheatSheet']) ? (is_array($user['cheatSheet']) ? $user['cheatSheet'] : json_decode($user['cheatSheet'], true)) : null;
        $user['spaceMode'] = !empty($user['spaceMode']);
        $user['spaceModeUntil'] = $user['spaceModeUntil'] ? (int)$user['spaceModeUntil'] : null;
        $user['partner'] = $partnerData;

        $coupleInfo = null;
        if (!empty($user['coupleId'])) {
            $cStmt = $pdo->prepare("SELECT id, relationshipStartDate, marriageDate, createdAt FROM couples WHERE id = ?");
            $cStmt->execute([$user['coupleId']]);
            $coupleInfo = $cStmt->fetch(PDO::FETCH_ASSOC) ?: null;
        }
        $user['coupleInfo'] = $coupleInfo;

        echo json_encode(['status' => 'success', 'user' => $user]);
        break;

    case 'updateProfile':
        $user = requireAuth($pdo);
        $uid = $user['uid']; // Derived strictly from verified token

        $displayName = trim($input['displayName'] ?? '');
        $photoURL = trim($input['photoURL'] ?? '');
        $gender = trim($input['gender'] ?? '');

        if (!$displayName) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'نام نمایشی الزامی است.']);
            exit();
        }

        if ($gender && in_array($gender, ['female', 'male'], true)) {
            $stmt = $pdo->prepare("UPDATE users SET displayName = ?, photoURL = ?, gender = ? WHERE uid = ?");
            $stmt->execute([$displayName, $photoURL, $gender, $uid]);
        } else {
            $stmt = $pdo->prepare("UPDATE users SET displayName = ?, photoURL = ? WHERE uid = ?");
            $stmt->execute([$displayName, $photoURL, $uid]);
        }

        // Update partner displays in couples table if paired
        if (!empty($user['coupleId'])) {
            $stmt = $pdo->prepare("UPDATE couples SET partner1Name = ? WHERE partner1Uid = ?");
            $stmt->execute([$displayName, $uid]);
            $stmt = $pdo->prepare("UPDATE couples SET partner2Name = ? WHERE partner2Uid = ?");
            $stmt->execute([$displayName, $uid]);
        }

        $stmt = $pdo->prepare("SELECT * FROM users WHERE uid = ?");
        $stmt->execute([$uid]);
        $updatedUser = $stmt->fetch();
        sanitizeUserForResponse($updatedUser);

        echo json_encode([
            'status' => 'success',
            'user' => $updatedUser,
            'message' => 'پروفایل با موفقیت به‌روزرسانی شد.'
        ]);
        break;

    case 'saveOnboarding':
        ensureUserSchema($pdo);
        ensurePeriodSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $targetId = !empty($user['coupleId']) ? $user['coupleId'] : $uid;

        $healthData = $input['onboardingHealthData'] ?? [];
        $cycleLength = (int)($input['cycleLength'] ?? ($healthData['cycleLength'] ?? 28));
        $periodLength = (int)($input['periodLength'] ?? ($healthData['periodLength'] ?? 7));
        $lastPeriodStartDate = trim($input['lastPeriodStartDate'] ?? ($healthData['lastPeriodStartDate'] ?? date('Y-m-d')));

        if ($cycleLength < 20 || $cycleLength > 60) $cycleLength = 28;
        if ($periodLength < 2 || $periodLength > 15) $periodLength = 7;

        // Calculate BMI if height and weight present
        $heightCm = (float)($healthData['heightCm'] ?? 170);
        $weightKg = (float)($healthData['weightKg'] ?? 70);
        if ($heightCm > 0 && $weightKg > 0) {
            $heightM = $heightCm / 100.0;
            $healthData['bmi'] = round($weightKg / ($heightM * $heightM), 1);
        }
        $healthData['completedAt'] = date('Y-m-d H:i:s');

        // 1. Update user record
        $jsonHealth = json_encode($healthData, JSON_UNESCAPED_UNICODE);
        $uStmt = $pdo->prepare("UPDATE users SET onboardingCompleted = 1, onboardingHealthData = ?, gender = 'female' WHERE uid = ?");
        $uStmt->execute([$jsonHealth, $uid]);

        // 2. Save Period Settings for user / couple
        $stmt = $pdo->prepare("
            INSERT INTO couple_period_settings 
            (coupleId, trackerOwnerUid, cycleLength, periodLength, lastPeriodStartDate, goalMode, birthDate, viewMode, updatedBy, updatedAt)
            VALUES (?, ?, ?, ?, ?, 'track', '2000-01-01', 'circular', ?, NOW())
            ON DUPLICATE KEY UPDATE
            trackerOwnerUid = COALESCE(trackerOwnerUid, VALUES(trackerOwnerUid)),
            cycleLength = VALUES(cycleLength),
            periodLength = VALUES(periodLength),
            lastPeriodStartDate = VALUES(lastPeriodStartDate),
            updatedBy = VALUES(updatedBy),
            updatedAt = NOW()
        ");
        $stmt->execute([$targetId, $uid, $cycleLength, $periodLength, $lastPeriodStartDate, $uid]);

        // 3. Seed initial period logs for periodLength consecutive days
        try {
            $startTs = strtotime($lastPeriodStartDate);
            if ($startTs) {
                for ($dayOffset = 0; $dayOffset < $periodLength; $dayOffset++) {
                    $logDate = date('Y-m-d', strtotime("+$dayOffset day", $startTs));
                    $logId = 'log_' . md5($targetId . '_' . $logDate);
                    $isStart = ($dayOffset === 0) ? 1 : 0;

                    $logStmt = $pdo->prepare("
                        INSERT INTO couple_period_logs
                        (id, coupleId, date, isPeriodDay, isPeriodStart, flow, waterGlasses, loggedByUid, loggedByName, createdAt)
                        VALUES (?, ?, ?, 1, ?, 'medium', 4, ?, ?, NOW())
                        ON DUPLICATE KEY UPDATE
                        isPeriodDay = 1,
                        isPeriodStart = VALUES(isPeriodStart),
                        flow = VALUES(flow)
                    ");
                    $logStmt->execute([$logId, $targetId, $logDate, $isStart, $uid, $user['displayName'] ?? 'پارتنر']);
                }
            }
        } catch (Exception $logEx) {
            error_log("Failed to seed onboarding period logs: " . $logEx->getMessage());
        }

        // Return updated user
        $stmt = $pdo->prepare("SELECT * FROM users WHERE uid = ?");
        $stmt->execute([$uid]);
        $updatedUser = $stmt->fetch();
        sanitizeUserForResponse($updatedUser);

        echo json_encode([
            'status' => 'success',
            'user' => $updatedUser,
            'message' => 'اطلاعات سلامت و چرخه با موفقیت ذخیره شد.'
        ]);
        break;

    case 'unpair':
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $partnerUid = $user['partnerUid'];
        $coupleId = $user['coupleId'];

        if ($coupleId) {
            // 1. Immediately revoke health period sharing and couple period settings
            try {
                $pdo->prepare("DELETE FROM period_sharing WHERE coupleId = ? OR partnerUid IN (?, ?)")->execute([$coupleId, $uid, $partnerUid]);
                $pdo->prepare("DELETE FROM couple_period_settings WHERE coupleId = ?")->execute([$coupleId]);
            } catch (Exception $e) {}

            // 2. Archive wishlist items so both retain their personal copy
            try {
                $wStmt = $pdo->prepare("SELECT * FROM wishlist WHERE coupleId = ?");
                $wStmt->execute([$coupleId]);
                $wishItems = $wStmt->fetchAll(PDO::FETCH_ASSOC);

                if (!empty($partnerUid) && !empty($wishItems)) {
                    foreach ($wishItems as $item) {
                        $newId = 'wish_' . bin2hex(random_bytes(10));
                        $dupStmt = $pdo->prepare("INSERT INTO wishlist (id, coupleId, title, category, budget, description, link, linkPreview, date, progress, isCompleted, createdBy, createdByName, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
                        $dupStmt->execute([
                            $newId,
                            $partnerUid, // Personal copy for partner
                            $item['title'],
                            $item['category'],
                            $item['budget'] ?? 'medium',
                            $item['description'],
                            $item['link'],
                            $item['linkPreview'],
                            $item['date'],
                            $item['progress'],
                            $item['isCompleted'],
                            $item['createdBy'],
                            $item['createdByName']
                        ]);
                    }
                }
                // Convert original couple items to initiator personal copy
                $pdo->prepare("UPDATE wishlist SET coupleId = ? WHERE coupleId = ?")->execute([$uid, $coupleId]);
            } catch (Exception $e) {}

            // 3. Remove push subscriptions linked to this couple
            try {
                $pdo->prepare("UPDATE push_subscriptions SET coupleId = NULL WHERE coupleId = ?")->execute([$coupleId]);
            } catch (Exception $e) {}

            // 4. Delete couples record
            $pdo->prepare("DELETE FROM couples WHERE id = ?")->execute([$coupleId]);
        }

        $pdo->prepare("UPDATE users SET partnerEmail = NULL, partnerUid = NULL, coupleId = NULL WHERE uid = ?")->execute([$uid]);
        if ($partnerUid) {
            $pdo->prepare("UPDATE users SET partnerEmail = NULL, partnerUid = NULL, coupleId = NULL WHERE uid = ?")->execute([$partnerUid]);
        }

        echo json_encode(['status' => 'success', 'message' => 'اتصال با موفقیت قطع شد و داده‌های شخصی تفکیک شدند.']);
        break;

    case 'updateAnniversaries':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $relationshipStartDate = trim($input['relationshipStartDate'] ?? '');
        $marriageDate = trim($input['marriageDate'] ?? '');

        $stmt = $pdo->prepare("UPDATE couples SET relationshipStartDate = ?, marriageDate = ? WHERE id = ?");
        $stmt->execute([$relationshipStartDate ?: null, $marriageDate ?: null, $coupleId]);

        echo json_encode([
            'status' => 'success',
            'relationshipStartDate' => $relationshipStartDate,
            'marriageDate' => $marriageDate,
            'message' => 'تاریخ‌های سالگرد با موفقیت ذخیره شد.'
        ]);
        break;

    // ----------------------------------------------------
    // COUPLE PAIRING (HARDENED WITH BASE32 & RATE LIMIT)
    // ----------------------------------------------------
    case 'pairByCode':
        $user = requireAuth($pdo);
        $myUid = $user['uid'];
        $code = strtoupper(trim($input['code'] ?? ''));

        // Rate limit: 5 attempts per 15 minutes by user + IP
        $clientIp = getClientIp();
        $rateKey = md5($clientIp . '|' . $myUid);
        checkRateLimitGate($pdo, $rateKey, 'pairByCode', 5, 900);

        if (!$code) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'کد اتصال نامعتبر است.']);
            exit();
        }

        if ($user['coupleCode'] === $code) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شما نمی‌توانید کد خودتان را وارد کنید!']);
            exit();
        }

        // Find partner by code
        $stmt = $pdo->prepare("SELECT * FROM users WHERE coupleCode = ?");
        $stmt->execute([$code]);
        $partner = $stmt->fetch();

        if (!$partner) {
            recordRateLimitFailure($pdo, $rateKey, 'pairByCode', 5, 900);
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'کد زوجین یافت نشد. لطفاً کد را بررسی کنید.']);
            exit();
        }

        resetRateLimit($pdo, $rateKey, 'pairByCode');

        $coupleId = 'couple_' . min($myUid, $partner['uid']) . '_' . max($myUid, $partner['uid']);

        // Update profiles
        $stmt = $pdo->prepare("UPDATE users SET partnerUid = ?, partnerEmail = ?, coupleId = ? WHERE uid = ?");
        $stmt->execute([$partner['uid'], $partner['email'], $coupleId, $myUid]);

        $stmt = $pdo->prepare("UPDATE users SET partnerUid = ?, partnerEmail = ?, coupleId = ? WHERE uid = ?");
        $stmt->execute([$myUid, $user['email'], $coupleId, $partner['uid']]);

        // Insert or update couples table
        $stmt = $pdo->prepare("REPLACE INTO couples (id, partner1Uid, partner1Email, partner1Name, partner2Uid, partner2Email, partner2Name) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([
            $coupleId,
            $myUid,
            $user['email'],
            $user['displayName'],
            $partner['uid'],
            $partner['email'],
            $partner['displayName']
        ]);

        // Migrate solo period settings & logs to shared coupleId
        try {
            ensurePeriodSchema($pdo);
            $pdo->prepare("
                INSERT IGNORE INTO couple_period_settings 
                (coupleId, trackerOwnerUid, cycleLength, periodLength, lastPeriodStartDate, goalMode, birthDate, viewMode, updatedBy)
                SELECT ?, trackerOwnerUid, cycleLength, periodLength, lastPeriodStartDate, goalMode, birthDate, viewMode, updatedBy
                FROM couple_period_settings 
                WHERE coupleId IN (?, ?) 
                ORDER BY updatedAt DESC LIMIT 1
            ")->execute([$coupleId, $myUid, $partner['uid']]);

            $pdo->prepare("UPDATE IGNORE couple_period_logs SET coupleId = ? WHERE coupleId IN (?, ?)")
                ->execute([$coupleId, $myUid, $partner['uid']]);

            // Migrate solo wishlist, memories, comments, and pokes to shared coupleId
            $pdo->prepare("UPDATE IGNORE wishlist SET coupleId = ? WHERE coupleId IN (?, ?)")->execute([$coupleId, $myUid, $partner['uid']]);
            $pdo->prepare("UPDATE IGNORE memories SET coupleId = ? WHERE coupleId IN (?, ?)")->execute([$coupleId, $myUid, $partner['uid']]);
            $pdo->prepare("UPDATE IGNORE memory_comments SET coupleId = ? WHERE coupleId IN (?, ?)")->execute([$coupleId, $myUid, $partner['uid']]);
            $pdo->prepare("UPDATE IGNORE pokes SET coupleId = ? WHERE coupleId IN (?, ?)")->execute([$coupleId, $myUid, $partner['uid']]);
        } catch (Exception $migEx) {
            error_log("Couple period sync notice: " . $migEx->getMessage());
        }

        echo json_encode(['status' => 'success', 'coupleId' => $coupleId]);
        break;

    // ----------------------------------------------------
    // SECURE IMAGE UPLOAD (EXIF STRIPPED, GD RE-ENCODED, 5MB CAP & USER QUOTA)
    // ----------------------------------------------------
    case 'uploadImage':
        $user = requireAuth($pdo);
        $uid = $user['uid'];

        // Hourly User Quota: Max 30 uploads or 50MB per hour
        $qStmt = $pdo->prepare("SELECT COUNT(*) as cnt, COALESCE(SUM(file_size), 0) as total_size FROM user_uploads WHERE uid = ? AND uploadedAt > DATE_SUB(NOW(), INTERVAL 1 HOUR)");
        $qStmt->execute([$uid]);
        $quota = $qStmt->fetch();
        if ((int)$quota['cnt'] >= 30 || (int)$quota['total_size'] >= (50 * 1024 * 1024)) {
            http_response_code(429);
            echo json_encode(['status' => 'error', 'message' => 'سقف تعداد یا حجم آپلود در این ساعت تکمیل شده است. لطفاً بعداً تلاش کنید.']);
            exit();
        }

        $folder = preg_replace('/[^a-zA-Z0-9_-]/', '', $input['folder'] ?? $_POST['folder'] ?? 'avatars');
        if (!in_array($folder, ['avatars', 'memories', 'chat'], true)) {
            $folder = 'avatars';
        }

        $uploadBase = __DIR__ . '/uploads';
        $uploadDir = $uploadBase . '/' . $folder;
        if (!is_dir($uploadDir)) {
            @mkdir($uploadDir, 0755, true);
        }

        $imageRawData = null;

        // 1. Multipart upload
        if (isset($_FILES['image']) && is_uploaded_file($_FILES['image']['tmp_name'])) {
            $tmpPath = $_FILES['image']['tmp_name'];
            $imageRawData = file_get_contents($tmpPath);
        }
        // 2. Base64 payload
        else {
            $base64 = $input['image'] ?? $input['dataUrl'] ?? $_POST['image'] ?? '';
            if (!$base64) {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'message' => 'تصویری دریافت نشد.']);
                exit();
            }

            if (preg_match('/^data:image\/(\w+);base64,/', $base64)) {
                $base64 = substr($base64, strpos($base64, ',') + 1);
            }
            $imageRawData = base64_decode($base64, true);
        }

        if (!$imageRawData || strlen($imageRawData) < 12) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'داده‌های تصویر ارسالی نامعتبر است.']);
            exit();
        }

        // Strict 5 MB Maximum File Size Cap
        if (strlen($imageRawData) > (5 * 1024 * 1024)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'حجم تصویر نباید بیشتر از ۵ مگابایت باشد.']);
            exit();
        }

        // Deep Content Verification: MIME type check via finfo
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $realMime = $finfo->buffer($imageRawData);
        $allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
        if (!in_array($realMime, $allowedMimes, true)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فرمت فایل مجاز نیست. فقط تصاویر JPEG, PNG و WebP پذیرفته می‌شوند.']);
            exit();
        }

        // Verify valid image geometry via getimagesizefromstring
        $imgInfo = @getimagesizefromstring($imageRawData);
        if ($imgInfo === false || empty($imgInfo[0]) || empty($imgInfo[1])) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فایل ارسالی یک تصویر معتبر نیست.']);
            exit();
        }

        // Neutralize Polyglots & Strip EXIF/GPS: Re-encode image from raw raster using GD
        $srcImg = @imagecreatefromstring($imageRawData);
        if (!$srcImg) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'پردازش تصویر با خطا مواجه شد.']);
            exit();
        }

        $extension = 'jpg';
        if ($realMime === 'image/png') $extension = 'png';
        elseif ($realMime === 'image/webp') $extension = 'webp';

        $filename = $folder . '_' . bin2hex(random_bytes(10)) . '_' . time() . '.' . $extension;
        $destPath = $uploadDir . '/' . $filename;

        $saveSuccess = false;
        if ($extension === 'png') {
            imagealphablending($srcImg, false);
            imagesavealpha($srcImg, true);
            $saveSuccess = imagepng($srcImg, $destPath, 8);
        } elseif ($extension === 'webp' && function_exists('imagewebp')) {
            $saveSuccess = imagewebp($srcImg, $destPath, 85);
        } else {
            $saveSuccess = imagejpeg($srcImg, $destPath, 85);
        }
        imagedestroy($srcImg);

        if (!$saveSuccess || !file_exists($destPath)) {
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'خطا در ذخیره تصویر روی هاست.']);
            exit();
        }

        // Track upload against user quota
        $fileSize = filesize($destPath);
        $uTrack = $pdo->prepare("INSERT INTO user_uploads (uid, filename, file_size, uploadedAt) VALUES (?, ?, ?, NOW())");
        $uTrack->execute([$uid, $filename, $fileSize]);

        $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? "https://" : "https://";
        $host = $_SERVER['HTTP_HOST'] ?? 'toghrool.ir';
        $fullUrl = $protocol . $host . '/uploads/' . $folder . '/' . $filename;

        echo json_encode([
            'status' => 'success',
            'url' => $fullUrl,
            'relativeUrl' => '/uploads/' . $folder . '/' . $filename,
            'filename' => $filename
        ]);
        break;

    // ----------------------------------------------------
    // PERIOD TRACKER (SENSITIVE HEALTH DATA - SCOPED STRICTLY TO OWNER & SHARING PERMISSIONS)
    // ----------------------------------------------------
    case 'getPeriodData':
        list($user, $targetId) = requirePeriodTarget($pdo);

        // 1. Settings & Owner Resolution
        $stmt = $pdo->prepare("SELECT * FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $settings = $stmt->fetch();

        if ($settings) {
            $settings['cycleLength'] = (int)($settings['cycleLength'] ?: 28);
            $settings['periodLength'] = (int)($settings['periodLength'] ?: 5);
            $settings['birthDate'] = !empty($settings['birthDate']) ? $settings['birthDate'] : '2000-01-01';
        }

        $ownerUid = $settings ? ($settings['trackerOwnerUid'] ?? null) : null;
        // If owner is not established yet, requester is treated as potential owner during initial setup
        $isOwner = $ownerUid ? ($user['uid'] === $ownerUid) : (($user['gender'] ?? 'female') !== 'male');

        // 2. Sharing Permissions
        $stmt = $pdo->prepare("SELECT * FROM period_sharing WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $rowSharing = $stmt->fetch();

        if ($rowSharing) {
            $sharing = [
                'sharePhase' => (bool)$rowSharing['sharePhase'],
                'shareNextPeriod' => (bool)$rowSharing['shareNextPeriod'],
                'shareFertileWindow' => (bool)$rowSharing['shareFertileWindow'],
                'shareFlow' => (bool)$rowSharing['shareFlow'],
                'shareMood' => (bool)$rowSharing['shareMood'],
                'shareSymptoms' => (bool)$rowSharing['shareSymptoms'],
                'shareSex' => (bool)$rowSharing['shareSex'],
                'shareTests' => (bool)$rowSharing['shareTests'],
                'shareNotes' => (bool)$rowSharing['shareNotes'],
                'allowPartnerLogging' => (bool)$rowSharing['allowPartnerLogging']
            ];
        } else {
            // Default sharing: Only sharePhase and shareNextPeriod are ON. Sex, notes, tests NEVER default to partner.
            $sharing = [
                'sharePhase' => true,
                'shareNextPeriod' => true,
                'shareFertileWindow' => false,
                'shareFlow' => false,
                'shareMood' => false,
                'shareSymptoms' => false,
                'shareSex' => false,
                'shareTests' => false,
                'shareNotes' => false,
                'allowPartnerLogging' => false
            ];
        }

        // 3. Daily Logs with Strict Server-Side Filtering
        $stmt = $pdo->prepare("SELECT * FROM couple_period_logs WHERE coupleId = ? ORDER BY date DESC");
        $stmt->execute([$targetId]);
        $rawLogs = $stmt->fetchAll();

        $logs = [];
        foreach ($rawLogs as $row) {
            if ($isOwner) {
                // Owner receives all sensitive health data
                $logs[] = [
                    'id' => $row['id'],
                    'date' => $row['date'],
                    'isPeriodDay' => (bool)$row['isPeriodDay'],
                    'isPeriodStart' => (bool)$row['isPeriodStart'],
                    'flow' => $row['flow'] ?: 'none',
                    'moods' => $row['moods'] ? json_decode($row['moods'], true) : [],
                    'symptoms' => $row['symptoms'] ? json_decode($row['symptoms'], true) : [],
                    'discharge' => $row['discharge'] ?: 'none',
                    'sex' => $row['sex'] ?: 'none',
                    'ovulationTestResult' => $row['ovulationTestResult'] ?: 'none',
                    'pregnancyTestResult' => $row['pregnancyTestResult'] ?: 'none',
                    'sharePregnancyTestWithPartner' => (bool)($row['sharePregnancyTestWithPartner'] ?? 0),
                    'waterGlasses' => (int)($row['waterGlasses'] ?? 4),
                    'notes' => $row['notes'] ?: '',
                    'loggedByUid' => $row['loggedByUid'] ?: '',
                    'loggedByName' => $row['loggedByName'] ?: '',
                    'createdAt' => $row['createdAt'] ?? date('c')
                ];
            } else {
                // Partner (Observer): ONLY permitted fields are included. Unpermitted fields are COMPLETELY OMITTED.
                $item = [
                    'id' => $row['id'],
                    'date' => $row['date']
                ];

                if ($sharing['sharePhase']) {
                    $item['isPeriodDay'] = (bool)$row['isPeriodDay'];
                    $item['isPeriodStart'] = (bool)$row['isPeriodStart'];
                }

                if ($sharing['shareFlow'] && !empty($row['flow']) && $row['flow'] !== 'none') {
                    $item['flow'] = $row['flow'];
                }

                if ($sharing['shareMood'] && !empty($row['moods'])) {
                    $moodsArr = json_decode($row['moods'], true);
                    if (!empty($moodsArr)) {
                        $item['moods'] = $moodsArr;
                    }
                }

                if ($sharing['shareSymptoms'] && !empty($row['symptoms'])) {
                    $symptomsArr = json_decode($row['symptoms'], true);
                    if (!empty($symptomsArr)) {
                        $item['symptoms'] = $symptomsArr;
                    }
                }

                if ($sharing['shareFertileWindow'] && !empty($row['discharge']) && $row['discharge'] !== 'none') {
                    $item['discharge'] = $row['discharge'];
                }

                // Sex log is NEVER sent unless shareSex is true
                if ($sharing['shareSex'] && !empty($row['sex']) && $row['sex'] !== 'none') {
                    $item['sex'] = $row['sex'];
                }

                // Tests: Ovulation kit if shareTests; Pregnancy test ONLY if both shareTests AND log-level sharePregnancyTestWithPartner is true
                if ($sharing['shareTests']) {
                    if (!empty($row['ovulationTestResult']) && $row['ovulationTestResult'] !== 'none') {
                        $item['ovulationTestResult'] = $row['ovulationTestResult'];
                    }
                    if (!empty($row['sharePregnancyTestWithPartner']) && !empty($row['pregnancyTestResult']) && $row['pregnancyTestResult'] !== 'none') {
                        $item['pregnancyTestResult'] = $row['pregnancyTestResult'];
                    }
                }

                // Notes are NEVER sent unless shareNotes is true
                if ($sharing['shareNotes'] && !empty($row['notes'])) {
                    $item['notes'] = $row['notes'];
                }

                $logs[] = $item;
            }
        }

        // Response payload
        if ($settings) {
            $settings['isOwner'] = $isOwner;
            $settings['trackerOwnerUid'] = $ownerUid;
            $settings['allowPartnerLogging'] = $sharing['allowPartnerLogging'];
        }

        echo json_encode([
            'status' => 'success',
            'isOwner' => $isOwner,
            'trackerOwnerUid' => $ownerUid,
            'settings' => $settings ?: null,
            'sharing' => $sharing,
            'logs' => $logs
        ]);
        break;

    case 'savePeriodSettings':
        list($user, $targetId) = requirePeriodTarget($pdo);
        $settings = $input['settings'] ?? [];

        // Check ownership
        $stmt = $pdo->prepare("SELECT trackerOwnerUid FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $existing = $stmt->fetch();
        $existingOwner = $existing['trackerOwnerUid'] ?? null;

        if ($existingOwner && $user['uid'] !== $existingOwner && ($user['gender'] ?? 'female') === 'male') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'code' => 'FORBIDDEN_NOT_OWNER',
                'message' => 'تنها صاحب ترکر مجاز به تغییر تنظیمات پریود است.'
            ]);
            exit();
        }

        // Set owner if not established or if female owner is saving
        $trackerOwnerUid = (($user['gender'] ?? 'female') !== 'male') ? $user['uid'] : ($existingOwner ?: ($settings['trackerOwnerUid'] ?? $user['uid']));

        $cycleLength = (int)($settings['cycleLength'] ?? 28);
        $periodLength = (int)($settings['periodLength'] ?? 5);
        $lastPeriodStartDate = $settings['lastPeriodStartDate'] ?? date('Y-m-d');
        $goalMode = $settings['goalMode'] ?? 'track';
        $birthDate = !empty($settings['birthDate']) ? $settings['birthDate'] : '2000-01-01';
        $viewMode = $settings['viewMode'] ?? 'circular';
        $updatedBy = $user['uid'];

        $stmt = $pdo->prepare("
            INSERT INTO couple_period_settings 
                (coupleId, trackerOwnerUid, cycleLength, periodLength, lastPeriodStartDate, goalMode, birthDate, viewMode, updatedBy, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
            ON DUPLICATE KEY UPDATE 
                trackerOwnerUid = VALUES(trackerOwnerUid),
                cycleLength = VALUES(cycleLength),
                periodLength = VALUES(periodLength),
                lastPeriodStartDate = VALUES(lastPeriodStartDate),
                goalMode = VALUES(goalMode),
                birthDate = VALUES(birthDate),
                viewMode = VALUES(viewMode),
                updatedBy = VALUES(updatedBy),
                updatedAt = NOW()
        ");
        $stmt->execute([$targetId, $trackerOwnerUid, $cycleLength, $periodLength, $lastPeriodStartDate, $goalMode, $birthDate, $viewMode, $updatedBy]);

        echo json_encode([
            'status' => 'success',
            'settings' => [
                'trackerOwnerUid' => $trackerOwnerUid,
                'isOwner' => ($user['uid'] === $trackerOwnerUid),
                'cycleLength' => $cycleLength,
                'periodLength' => $periodLength,
                'lastPeriodStartDate' => $lastPeriodStartDate,
                'goalMode' => $goalMode,
                'birthDate' => $birthDate,
                'viewMode' => $viewMode
            ]
        ]);
        break;

    case 'savePeriodSharing':
        list($user, $targetId) = requirePeriodTarget($pdo);

        // Verify owner
        $stmt = $pdo->prepare("SELECT trackerOwnerUid FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $settings = $stmt->fetch();
        $ownerUid = $settings['trackerOwnerUid'] ?? null;

        if (!$ownerUid) {
            $ownerUid = $user['uid'];
            $pdo->prepare("UPDATE couple_period_settings SET trackerOwnerUid = ? WHERE coupleId = ?")->execute([$ownerUid, $targetId]);
        }

        if ($user['uid'] !== $ownerUid && ($user['gender'] ?? 'female') === 'male') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'code' => 'FORBIDDEN_NOT_OWNER',
                'message' => 'تنها صاحب ترکر مجاز به تغییر تنظیمات اشتراک‌گذاری است.'
            ]);
            exit();
        }

        $sharing = $input['sharing'] ?? [];
        $sharePhase = !empty($sharing['sharePhase']) ? 1 : 0;
        $shareNextPeriod = !empty($sharing['shareNextPeriod']) ? 1 : 0;
        $shareFertileWindow = !empty($sharing['shareFertileWindow']) ? 1 : 0;
        $shareFlow = !empty($sharing['shareFlow']) ? 1 : 0;
        $shareMood = !empty($sharing['shareMood']) ? 1 : 0;
        $shareSymptoms = !empty($sharing['shareSymptoms']) ? 1 : 0;
        $shareSex = !empty($sharing['shareSex']) ? 1 : 0;
        $shareTests = !empty($sharing['shareTests']) ? 1 : 0;
        $shareNotes = !empty($sharing['shareNotes']) ? 1 : 0;
        $allowPartnerLogging = !empty($sharing['allowPartnerLogging']) ? 1 : 0;

        $stmt = $pdo->prepare("
            INSERT INTO period_sharing 
                (coupleId, ownerUid, sharePhase, shareNextPeriod, shareFertileWindow, shareFlow, shareMood, shareSymptoms, shareSex, shareTests, shareNotes, allowPartnerLogging, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
            ON DUPLICATE KEY UPDATE 
                ownerUid = VALUES(ownerUid),
                sharePhase = VALUES(sharePhase),
                shareNextPeriod = VALUES(shareNextPeriod),
                shareFertileWindow = VALUES(shareFertileWindow),
                shareFlow = VALUES(shareFlow),
                shareMood = VALUES(shareMood),
                shareSymptoms = VALUES(shareSymptoms),
                shareSex = VALUES(shareSex),
                shareTests = VALUES(shareTests),
                shareNotes = VALUES(shareNotes),
                allowPartnerLogging = VALUES(allowPartnerLogging),
                updatedAt = NOW()
        ");
        $stmt->execute([
            $targetId, $ownerUid, $sharePhase, $shareNextPeriod, $shareFertileWindow, $shareFlow, $shareMood, $shareSymptoms, $shareSex, $shareTests, $shareNotes, $allowPartnerLogging
        ]);

        echo json_encode([
            'status' => 'success',
            'sharing' => [
                'sharePhase' => (bool)$sharePhase,
                'shareNextPeriod' => (bool)$shareNextPeriod,
                'shareFertileWindow' => (bool)$shareFertileWindow,
                'shareFlow' => (bool)$shareFlow,
                'shareMood' => (bool)$shareMood,
                'shareSymptoms' => (bool)$shareSymptoms,
                'shareSex' => (bool)$shareSex,
                'shareTests' => (bool)$shareTests,
                'shareNotes' => (bool)$shareNotes,
                'allowPartnerLogging' => (bool)$allowPartnerLogging
            ]
        ]);
        break;

    case 'savePeriodLog':
        list($user, $targetId) = requirePeriodTarget($pdo);
        $log = $input['log'] ?? [];

        if (empty($log['date'])) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'تاریخ ثبت الزامی است.']);
            exit();
        }

        // Ownership & Partner logging authorization check
        $stmt = $pdo->prepare("SELECT trackerOwnerUid FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $settings = $stmt->fetch();
        $ownerUid = $settings['trackerOwnerUid'] ?? null;
        $isOwner = $ownerUid ? ($user['uid'] === $ownerUid) : (($user['gender'] ?? 'female') !== 'male');

        if (!$isOwner) {
            // Check allowPartnerLogging in period_sharing
            $stmt = $pdo->prepare("SELECT allowPartnerLogging FROM period_sharing WHERE coupleId = ?");
            $stmt->execute([$targetId]);
            $sharingRow = $stmt->fetch();
            $allowPartnerLogging = !empty($sharingRow['allowPartnerLogging']);

            if (!$allowPartnerLogging) {
                http_response_code(403);
                echo json_encode([
                    'status' => 'error',
                    'code' => 'FORBIDDEN_PARTNER_LOGGING_DISABLED',
                    'message' => 'امکان ثبت لاگ توسط صاحب ترکر غیرفعال شده است.'
                ]);
                exit();
            }
        }

        $id = generateId('log_');
        $date = $log['date'];
        $isPeriodDay = !empty($log['isPeriodDay']) ? 1 : 0;
        $isPeriodStart = !empty($log['isPeriodStart']) ? 1 : 0;
        $loggedByUid = $user['uid'];
        $loggedByName = $user['displayName'];

        if ($isOwner) {
            // Owner can log all fields
            $flow = $log['flow'] ?? 'none';
            $moods = !empty($log['moods']) ? json_encode($log['moods']) : '[]';
            $symptoms = !empty($log['symptoms']) ? json_encode($log['symptoms']) : '[]';
            $discharge = $log['discharge'] ?? 'none';
            $sex = $log['sex'] ?? 'none';
            $ovulationTestResult = $log['ovulationTestResult'] ?? 'none';
            $pregnancyTestResult = $log['pregnancyTestResult'] ?? 'none';
            $sharePregnancyTestWithPartner = !empty($log['sharePregnancyTestWithPartner']) ? 1 : 0;
            $waterGlasses = (int)($log['waterGlasses'] ?? 4);
            $notes = $log['notes'] ?? '';
        } else {
            // Partner can ONLY log simple period start/day; sensitive fields are strictly suppressed
            $flow = 'none';
            $moods = '[]';
            $symptoms = '[]';
            $discharge = 'none';
            $sex = 'none';
            $ovulationTestResult = 'none';
            $pregnancyTestResult = 'none';
            $sharePregnancyTestWithPartner = 0;
            $waterGlasses = 4;
            $notes = '';
        }

        $stmt = $pdo->prepare("
            INSERT INTO couple_period_logs 
                (id, coupleId, date, isPeriodDay, isPeriodStart, flow, moods, symptoms, discharge, sex, ovulationTestResult, pregnancyTestResult, sharePregnancyTestWithPartner, waterGlasses, notes, loggedByUid, loggedByName, createdAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
            ON DUPLICATE KEY UPDATE 
                isPeriodDay = VALUES(isPeriodDay),
                isPeriodStart = VALUES(isPeriodStart),
                flow = VALUES(flow),
                moods = VALUES(moods),
                symptoms = VALUES(symptoms),
                discharge = VALUES(discharge),
                sex = VALUES(sex),
                ovulationTestResult = VALUES(ovulationTestResult),
                pregnancyTestResult = VALUES(pregnancyTestResult),
                sharePregnancyTestWithPartner = VALUES(sharePregnancyTestWithPartner),
                waterGlasses = VALUES(waterGlasses),
                notes = VALUES(notes),
                loggedByUid = VALUES(loggedByUid),
                loggedByName = VALUES(loggedByName)
        ");
        $stmt->execute([
            $id, $targetId, $date, $isPeriodDay, $isPeriodStart, $flow, $moods, $symptoms, $discharge, $sex, $ovulationTestResult, $pregnancyTestResult, $sharePregnancyTestWithPartner, $waterGlasses, $notes, $loggedByUid, $loggedByName
        ]);

        if ($isPeriodStart) {
            $stmt = $pdo->prepare("UPDATE couple_period_settings SET lastPeriodStartDate = ?, updatedAt = NOW() WHERE coupleId = ?");
            $stmt->execute([$date, $targetId]);
        }

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    case 'deletePeriodLog':
        list($user, $targetId) = requirePeriodTarget($pdo);

        // Only owner can delete period logs
        $stmt = $pdo->prepare("SELECT trackerOwnerUid FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $settings = $stmt->fetch();
        $ownerUid = $settings['trackerOwnerUid'] ?? null;

        if ($ownerUid && $user['uid'] !== $ownerUid && ($user['gender'] ?? 'female') === 'male') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'code' => 'FORBIDDEN_NOT_OWNER',
                'message' => 'تنها صاحب ترکر مجاز به حذف لاگ است.'
            ]);
            exit();
        }

        $id = trim($input['id'] ?? $_GET['id'] ?? '');
        $date = trim($input['date'] ?? $_GET['date'] ?? '');

        if (!$id && !$date) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه یا تاریخ مشخص نشده است.']);
            exit();
        }

        if ($id) {
            $stmt = $pdo->prepare("DELETE FROM couple_period_logs WHERE id = ? AND coupleId = ?");
            $stmt->execute([$id, $targetId]);
        } else {
            $stmt = $pdo->prepare("DELETE FROM couple_period_logs WHERE date = ? AND coupleId = ?");
            $stmt->execute([$date, $targetId]);
        }

        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'لاگ پریود یافت نشد یا دسترسی ندارید.']);
            exit();
        }

        echo json_encode(['status' => 'success']);
        break;

    case 'exportMyPeriodData':
        list($user, $targetId) = requirePeriodTarget($pdo);

        // Only owner can export
        $stmt = $pdo->prepare("SELECT trackerOwnerUid FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $settings = $stmt->fetch();
        $ownerUid = $settings['trackerOwnerUid'] ?? null;

        if ($ownerUid && $user['uid'] !== $ownerUid && ($user['gender'] ?? 'female') === 'male') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'code' => 'FORBIDDEN_NOT_OWNER',
                'message' => 'تنها صاحب ترکر مجاز به دریافت خروجی از داده‌ها است.'
            ]);
            exit();
        }

        $stmt = $pdo->prepare("SELECT * FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $fullSettings = $stmt->fetch();

        $stmt = $pdo->prepare("SELECT * FROM period_sharing WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $fullSharing = $stmt->fetch();

        $stmt = $pdo->prepare("SELECT * FROM couple_period_logs WHERE coupleId = ? ORDER BY date DESC");
        $stmt->execute([$targetId]);
        $fullLogs = $stmt->fetchAll();

        echo json_encode([
            'status' => 'success',
            'data' => [
                'exportedAt' => date('c'),
                'ownerUid' => $user['uid'],
                'settings' => $fullSettings,
                'sharing' => $fullSharing,
                'logs' => $fullLogs
            ]
        ]);
        break;

    case 'deleteMyPeriodData':
        list($user, $targetId) = requirePeriodTarget($pdo);

        // Only owner can delete all health data
        $stmt = $pdo->prepare("SELECT trackerOwnerUid FROM couple_period_settings WHERE coupleId = ?");
        $stmt->execute([$targetId]);
        $settings = $stmt->fetch();
        $ownerUid = $settings['trackerOwnerUid'] ?? null;

        if ($ownerUid && $user['uid'] !== $ownerUid && ($user['gender'] ?? 'female') === 'male') {
            http_response_code(403);
            echo json_encode([
                'status' => 'error',
                'code' => 'FORBIDDEN_NOT_OWNER',
                'message' => 'تنها صاحب ترکر مجاز به حذف کامل اطلاعات است.'
            ]);
            exit();
        }

        $pdo->prepare("DELETE FROM couple_period_logs WHERE coupleId = ?")->execute([$targetId]);
        $pdo->prepare("DELETE FROM couple_period_settings WHERE coupleId = ?")->execute([$targetId]);
        $pdo->prepare("DELETE FROM period_sharing WHERE coupleId = ?")->execute([$targetId]);

        echo json_encode([
            'status' => 'success',
            'message' => 'تمام داده‌های ترکر با موفقیت حذف شدند.'
        ]);
        break;

    // ----------------------------------------------------
    // MEMORIES (SCOPED TO AUTHENTICATED COUPLE)
    // ----------------------------------------------------
    case 'getMemories':
        ensureMemoriesSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];

        $stmt = $pdo->prepare("SELECT * FROM memories WHERE coupleId = ? ORDER BY date DESC, createdAt DESC");
        $stmt->execute([$coupleId]);
        $memories = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $cStmt = $pdo->prepare("SELECT * FROM memory_comments WHERE coupleId = ? ORDER BY createdAt ASC");
        $cStmt->execute([$coupleId]);
        $allComments = $cStmt->fetchAll(PDO::FETCH_ASSOC);

        $commentsByMem = [];
        foreach ($allComments as $c) {
            $mId = $c['memoryId'];
            if (!isset($commentsByMem[$mId])) {
                $commentsByMem[$mId] = [];
            }
            $commentsByMem[$mId][] = $c;
        }

        foreach ($memories as &$m) {
            $mId = $m['id'];
            $m['comments'] = $commentsByMem[$mId] ?? [];
            $m['isTimeCapsule'] = (bool)($m['isTimeCapsule'] ?? 0);
            $m['unlockDate'] = $m['unlockDate'] ?? null;
            if (!empty($m['reactions'])) {
                $decoded = json_decode($m['reactions'], true);
                $m['reactions'] = is_array($decoded) ? $decoded : [];
            } else {
                $m['reactions'] = [];
            }
        }
        unset($m);

        echo json_encode(['status' => 'success', 'memories' => $memories]);
        break;

    case 'addMemory':
        ensureMemoriesSchema($pdo);
        ensurePhase2Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $mem = $input['memory'] ?? [];

        if (empty($mem['title'])) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'عنوان خاطره الزامی است.']);
            exit();
        }

        // Server-generated ID
        $id = generateId('mem_');
        $reactionsJson = !empty($mem['reactions']) ? (is_string($mem['reactions']) ? $mem['reactions'] : json_encode($mem['reactions'], JSON_UNESCAPED_UNICODE)) : json_encode([]);

        $rawImageUrl = !empty($mem['rawImageUrl']) ? $mem['rawImageUrl'] : ($mem['imageUrl'] ?? '');
        $isTimeCapsule = !empty($mem['isTimeCapsule']) ? 1 : 0;
        $unlockDate = !empty($mem['unlockDate']) ? trim($mem['unlockDate']) : null;

        $stmt = $pdo->prepare("INSERT INTO memories (id, coupleId, title, date, imageUrl, rawImageUrl, content, isTimeCapsule, unlockDate, createdBy, createdByName, reactions, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $mem['title'] ?? '',
            $mem['date'] ?? date('Y-m-d'),
            $mem['imageUrl'] ?? '',
            $rawImageUrl,
            $mem['content'] ?? '',
            $isTimeCapsule,
            $unlockDate,
            $user['uid'],
            $user['displayName'],
            $reactionsJson
        ]);

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    case 'deleteMemory':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = trim($_GET['id'] ?? $input['id'] ?? '');

        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه خاطره مشخص نیست.']);
            exit();
        }

        $stmt = $pdo->prepare("DELETE FROM memory_comments WHERE memoryId = ? AND coupleId = ?");
        $stmt->execute([$id, $coupleId]);

        $stmt = $pdo->prepare("DELETE FROM memories WHERE id = ? AND coupleId = ?");
        $stmt->execute([$id, $coupleId]);

        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'خاطره یافت نشد یا دسترسی ندارید.']);
            exit();
        }

        echo json_encode(['status' => 'success']);
        break;

    case 'toggleMemoryReaction':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $memoryId = trim($input['memoryId'] ?? '');
        $emoji = trim($input['emoji'] ?? '');

        if (!$memoryId || !$emoji) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'اطلاعات واکنش ناقص است.']);
            exit();
        }

        $stmt = $pdo->prepare("SELECT reactions FROM memories WHERE id = ? AND coupleId = ?");
        $stmt->execute([$memoryId, $coupleId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'خاطره پیدا نشد یا متعلق به زوج شما نیست.']);
            exit();
        }

        $reactions = [];
        if (!empty($row['reactions'])) {
            $decoded = json_decode($row['reactions'], true);
            if (is_array($decoded)) {
                $reactions = $decoded;
            }
        }

        $existingIdx = -1;
        foreach ($reactions as $idx => $r) {
            if ($r['uid'] === $user['uid'] && $r['emoji'] === $emoji) {
                $existingIdx = $idx;
                break;
            }
        }

        if ($existingIdx >= 0) {
            array_splice($reactions, $existingIdx, 1);
        } else {
            $reactions[] = [
                'emoji' => $emoji,
                'uid' => $user['uid'],
                'userName' => $user['displayName']
            ];
        }

        $newReactionsJson = json_encode($reactions, JSON_UNESCAPED_UNICODE);
        $uStmt = $pdo->prepare("UPDATE memories SET reactions = ? WHERE id = ? AND coupleId = ?");
        $uStmt->execute([$newReactionsJson, $memoryId, $coupleId]);

        echo json_encode(['status' => 'success', 'reactions' => $reactions]);
        break;

    case 'addMemoryComment':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $memoryId = trim($input['memoryId'] ?? '');
        $text = trim($input['text'] ?? '');

        if (!$memoryId || !$text) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'متن نظر الزامی است.']);
            exit();
        }

        // Verify memory belongs to this couple
        $mStmt = $pdo->prepare("SELECT id FROM memories WHERE id = ? AND coupleId = ?");
        $mStmt->execute([$memoryId, $coupleId]);
        if (!$mStmt->fetch()) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'خاطره پیدا نشد.']);
            exit();
        }

        $commentId = generateId('mcomm_');
        $stmt = $pdo->prepare("INSERT INTO memory_comments (id, memoryId, coupleId, uid, userName, userPhoto, text, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $commentId,
            $memoryId,
            $coupleId,
            $user['uid'],
            $user['displayName'],
            $user['photoURL'] ?? null,
            $text
        ]);

        $cStmt = $pdo->prepare("SELECT * FROM memory_comments WHERE id = ?");
        $cStmt->execute([$commentId]);
        $comment = $cStmt->fetch(PDO::FETCH_ASSOC);

        echo json_encode(['status' => 'success', 'comment' => $comment]);
        break;

    case 'deleteMemoryComment':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $commentId = trim($input['commentId'] ?? $_GET['commentId'] ?? '');

        if (!$commentId) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه نظر مشخص نیست.']);
            exit();
        }

        // Scoped to couple and creator
        $stmt = $pdo->prepare("DELETE FROM memory_comments WHERE id = ? AND coupleId = ? AND uid = ?");
        $stmt->execute([$commentId, $coupleId, $user['uid']]);

        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'نظر یافت نشد یا دسترسی حذف ندارید.']);
            exit();
        }

        echo json_encode(['status' => 'success']);
        break;

    // ----------------------------------------------------
    // HEARTBEAT & REAL-TIME PRESENCE
    // ----------------------------------------------------
    case 'heartbeat':
        ensurePhase1Schema($pdo);
        ensurePhase2Schema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];

        $stmt = $pdo->prepare("UPDATE users SET isOnline = 1, lastActiveAt = ? WHERE uid = ?");
        $stmt->execute([time(), $uid]);

        $partnerData = null;
        if (!empty($user['partnerUid'])) {
            $stmt = $pdo->prepare("SELECT uid, displayName, photoURL, isOnline, lastActiveAt, gender, batteryLevel, needStatus, needUpdatedAt, cheatSheet, spaceMode, spaceModeUntil FROM users WHERE uid = ?");
            $stmt->execute([$user['partnerUid']]);
            $partner = $stmt->fetch();
            if ($partner) {
                $isRecent = (time() - ((int)($partner['lastActiveAt'] ?? 0))) < 60;
                $decodedPartnerCheat = !empty($partner['cheatSheet']) ? json_decode($partner['cheatSheet'], true) : null;
                $partnerData = [
                    'uid' => $partner['uid'],
                    'displayName' => $partner['displayName'],
                    'photoURL' => $partner['photoURL'],
                    'isOnline' => $isRecent ? 1 : 0,
                    'lastActiveAt' => $partner['lastActiveAt'],
                    'gender' => $partner['gender'] ?? 'female',
                    'batteryLevel' => (int)($partner['batteryLevel'] ?? 80),
                    'needStatus' => $partner['needStatus'] ?? 'calm',
                    'needUpdatedAt' => $partner['needUpdatedAt'] ? (int)$partner['needUpdatedAt'] : null,
                    'cheatSheet' => $decodedPartnerCheat,
                    'spaceMode' => !empty($partner['spaceMode']),
                    'spaceModeUntil' => $partner['spaceModeUntil'] ? (int)$partner['spaceModeUntil'] : null
                ];
            }
        }

        // Return user's own synced emotional status
        $myStmt = $pdo->prepare("SELECT batteryLevel, needStatus, needUpdatedAt, cheatSheet, spaceMode, spaceModeUntil FROM users WHERE uid = ?");
        $myStmt->execute([$uid]);
        $myRow = $myStmt->fetch();
        $myCheat = !empty($myRow['cheatSheet']) ? json_decode($myRow['cheatSheet'], true) : null;

        echo json_encode([
            'status' => 'success', 
            'partner' => $partnerData,
            'user' => [
                'batteryLevel' => (int)($myRow['batteryLevel'] ?? 80),
                'needStatus' => $myRow['needStatus'] ?? 'calm',
                'needUpdatedAt' => $myRow['needUpdatedAt'] ? (int)$myRow['needUpdatedAt'] : null,
                'cheatSheet' => $myCheat,
                'spaceMode' => !empty($myRow['spaceMode']),
                'spaceModeUntil' => $myRow['spaceModeUntil'] ? (int)$myRow['spaceModeUntil'] : null
            ]
        ]);
        break;

    // ----------------------------------------------------
    // EMOTIONAL STATUS (PHASE 1)
    // ----------------------------------------------------
    case 'updateEmotionalStatus':
        ensurePhase1Schema($pdo);
        $user = requireAuth($pdo);
        $battery = isset($input['batteryLevel']) ? max(0, min(100, (int)$input['batteryLevel'])) : 80;
        $needStatus = trim($input['needStatus'] ?? 'calm');
        $now = time();

        $stmt = $pdo->prepare("UPDATE users SET batteryLevel = ?, needStatus = ?, needUpdatedAt = ? WHERE uid = ?");
        $stmt->execute([$battery, $needStatus, $now, $user['uid']]);

        echo json_encode([
            'status' => 'success',
            'batteryLevel' => $battery,
            'needStatus' => $needStatus,
            'needUpdatedAt' => $now
        ]);
        break;

    // ----------------------------------------------------
    // LOVE PING (LONG-DISTANCE PING - PHASE 1)
    // ----------------------------------------------------
    case 'sendLovePing':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $recipientUid = $user['partnerUid'] ?? '';
        $id = generateId('poke_');
        $message = trim($input['message'] ?? 'الان به یادتم بود دلم برات پر کشید! 💖✨');

        $stmt = $pdo->prepare("INSERT INTO pokes (id, coupleId, senderUid, senderName, recipientUid, message, itemId, itemTitle, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'love_ping', 'الان به یادتم', 0, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $user['uid'],
            $user['displayName'],
            $recipientUid,
            $message
        ]);

        // Background Web Push Notification to partner's mobile device
        if (empty($recipientUid) && !empty($coupleId)) {
            $pStmt = $pdo->prepare("SELECT uid FROM users WHERE coupleId = ? AND uid != ? LIMIT 1");
            $pStmt->execute([$coupleId, $user['uid']]);
            $recipientUid = $pStmt->fetchColumn() ?: '';
        }

        if (!empty($recipientUid)) {
            sendPushToUser($pdo, $recipientUid, [
                'title' => 'الان به یادتم 💖',
                'body' => $user['displayName'] . ': ' . $message,
                'isLovePing' => true,
                'tag' => 'toghrool_love_ping_' . time(),
                'url' => '/'
            ]);
        }

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    // ----------------------------------------------------
    // WHITE FLAG SIGNAL (PEACE & RECONCILIATION - PHASE 2)
    // ----------------------------------------------------
    case 'sendWhiteFlag':
        ensurePhase2Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $recipientUid = $user['partnerUid'] ?? '';
        if (empty($recipientUid) && !empty($coupleId)) {
            $pStmt = $pdo->prepare("SELECT uid FROM users WHERE coupleId = ? AND uid != ? LIMIT 1");
            $pStmt->execute([$coupleId, $user['uid']]);
            $recipientUid = $pStmt->fetchColumn() ?: '';
        }

        $id = generateId('poke_');
        $message = trim($input['message'] ?? 'بیا قهر رو تموم کنیم، دلم برات تنگ شده 🕊️🤍');

        $stmt = $pdo->prepare("INSERT INTO pokes (id, coupleId, senderUid, senderName, recipientUid, message, itemId, itemTitle, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'white_flag', 'پرچم سفید 🏳️', 0, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $user['uid'],
            $user['displayName'],
            $recipientUid,
            $message
        ]);

        if (!empty($recipientUid)) {
            sendPushToUser($pdo, $recipientUid, [
                'title' => '🕊️ پرچم سفید از طرف ' . $user['displayName'],
                'body' => $message,
                'isLovePing' => true,
                'tag' => 'white_flag_' . time(),
                'url' => '/'
            ]);
        }

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    case 'acceptWhiteFlag':
        ensurePhase2Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $recipientUid = $user['partnerUid'] ?? '';
        if (empty($recipientUid) && !empty($coupleId)) {
            $pStmt = $pdo->prepare("SELECT uid FROM users WHERE coupleId = ? AND uid != ? LIMIT 1");
            $pStmt->execute([$coupleId, $user['uid']]);
            $recipientUid = $pStmt->fetchColumn() ?: '';
        }

        $pokeId = trim($input['pokeId'] ?? '');
        if ($pokeId) {
            $upStmt = $pdo->prepare("UPDATE pokes SET isRead = 1 WHERE id = ? AND recipientUid = ?");
            $upStmt->execute([$pokeId, $user['uid']]);
        }

        $id = generateId('poke_');
        $replyMessage = trim($input['message'] ?? 'منم دلم برات تنگ شده بود، آتش‌بس پذیرفته شد! بیا بغلم 🫂💖');

        $stmt = $pdo->prepare("INSERT INTO pokes (id, coupleId, senderUid, senderName, recipientUid, message, itemId, itemTitle, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'white_flag_accepted', 'آشتی و بغل 🫂💖', 0, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $user['uid'],
            $user['displayName'],
            $recipientUid,
            $replyMessage
        ]);

        if (!empty($recipientUid)) {
            sendPushToUser($pdo, $recipientUid, [
                'title' => '💖 آشتی پذیرفته شد!',
                'body' => $user['displayName'] . ': ' . $replyMessage,
                'isLovePing' => true,
                'tag' => 'white_flag_accepted_' . time(),
                'url' => '/'
            ]);
        }

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    // ----------------------------------------------------
    // PARTNER CHEAT-SHEET (PHASE 2)
    // ----------------------------------------------------
    case 'updateCheatSheet':
        ensurePhase2Schema($pdo);
        $user = requireAuth($pdo);
        $cheatSheet = $input['cheatSheet'] ?? [];
        $cheatJson = json_encode($cheatSheet, JSON_UNESCAPED_UNICODE);

        $stmt = $pdo->prepare("UPDATE users SET cheatSheet = ? WHERE uid = ?");
        $stmt->execute([$cheatJson, $user['uid']]);

        echo json_encode([
            'status' => 'success',
            'cheatSheet' => $cheatSheet,
            'message' => 'تقلب‌نامه شناخت با موفقیت ذخیره شد.'
        ]);
        break;

    // ----------------------------------------------------
    // SPACE MODE (PHASE 2)
    // ----------------------------------------------------
    case 'toggleSpaceMode':
        ensurePhase2Schema($pdo);
        $user = requireAuth($pdo);
        $enable = !empty($input['enable']);
        $durationHours = isset($input['hours']) ? max(1, min(72, (int)$input['hours'])) : 4;
        $until = $enable ? (time() + ($durationHours * 3600)) : null;

        $stmt = $pdo->prepare("UPDATE users SET spaceMode = ?, spaceModeUntil = ? WHERE uid = ?");
        $stmt->execute([$enable ? 1 : 0, $until, $user['uid']]);

        if ($enable && !empty($user['partnerUid'])) {
            sendPushToUser($pdo, $user['partnerUid'], [
                'title' => 'حالت خلوت و آرامش 🌿',
                'body' => $user['displayName'] . ' برای ریکاوری انرژی به کمی خلوت نیاز دارد.',
                'isLovePing' => false,
                'tag' => 'space_mode_' . time(),
                'url' => '/'
            ]);
        }

        echo json_encode([
            'status' => 'success',
            'spaceMode' => $enable,
            'spaceModeUntil' => $until
        ]);
        break;

    // ----------------------------------------------------
    // WISHLIST ITEMS (SCOPED STRICTLY TO COUPLE)
    // ----------------------------------------------------
    case 'getWishlist':
        ensurePhase1Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];

        $stmt = $pdo->prepare("SELECT * FROM wishlist WHERE coupleId = ? ORDER BY createdAt DESC");
        $stmt->execute([$coupleId]);
        $items = $stmt->fetchAll();

        foreach ($items as &$item) {
            $item['isCompleted'] = (bool)$item['isCompleted'];
            $item['progress'] = (int)$item['progress'];
            $item['budget'] = $item['budget'] ?? 'medium';
            if ($item['linkPreview']) {
                $item['linkPreview'] = json_decode($item['linkPreview'], true);
            }
        }

        echo json_encode(['status' => 'success', 'items' => $items]);
        break;

    case 'addWishlistItem':
        ensurePhase1Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $item = $input['item'] ?? [];

        if (empty($item['title'])) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'عنوان لیست آرزو ضروری است.']);
            exit();
        }

        $id = generateId('wish_');
        $linkPreviewJson = !empty($item['linkPreview']) ? json_encode($item['linkPreview']) : null;
        $budget = in_array($item['budget'] ?? '', ['economy', 'medium', 'luxury'], true) ? $item['budget'] : 'medium';

        $stmt = $pdo->prepare("INSERT INTO wishlist (id, coupleId, title, category, budget, description, link, linkPreview, date, progress, isCompleted, createdBy, createdByName, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $item['title'],
            $item['category'] ?? 'place',
            $budget,
            $item['description'] ?? '',
            $item['link'] ?? '',
            $linkPreviewJson,
            $item['date'] ?? null,
            (int)($item['progress'] ?? 0),
            !empty($item['isCompleted']) ? 1 : 0,
            $user['uid'],
            $user['displayName']
        ]);

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    case 'updateWishlistItem':
        ensurePhase1Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = $input['id'] ?? '';
        $updates = $input['updates'] ?? [];

        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه آرزو مشخص نشده است.']);
            exit();
        }

        $fields = [];
        $params = [];

        foreach (['title', 'category', 'budget', 'description', 'link', 'date', 'completedAt'] as $f) {
            if (isset($updates[$f])) {
                $fields[] = "`$f` = ?";
                $params[] = $updates[$f];
            }
        }

        if (isset($updates['progress'])) {
            $fields[] = "`progress` = ?";
            $params[] = (int)$updates['progress'];
        }

        if (isset($updates['isCompleted'])) {
            $fields[] = "`isCompleted` = ?";
            $params[] = $updates['isCompleted'] ? 1 : 0;
        }

        if (isset($updates['linkPreview'])) {
            $fields[] = "`linkPreview` = ?";
            $params[] = json_encode($updates['linkPreview']);
        }

        if (!empty($fields)) {
            $params[] = $id;
            $params[] = $coupleId;
            $sql = "UPDATE wishlist SET " . implode(', ', $fields) . " WHERE id = ? AND coupleId = ?";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
        }

        echo json_encode(['status' => 'success']);
        break;

    case 'deleteWishlistItem':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = trim($_GET['id'] ?? $input['id'] ?? '');

        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه آیتم مشخص نیست.']);
            exit();
        }

        $stmt = $pdo->prepare("DELETE FROM wishlist WHERE id = ? AND coupleId = ?");
        $stmt->execute([$id, $coupleId]);

        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'آیتم یافت نشد یا متعلق به زوج شما نیست.']);
            exit();
        }

        echo json_encode(['status' => 'success']);
        break;

    // ----------------------------------------------------
    // POKES / NOTIFICATIONS (SCOPED STRICTLY TO COUPLE)
    // ----------------------------------------------------
    case 'getPokes':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];

        $stmt = $pdo->prepare("SELECT * FROM pokes WHERE coupleId = ? AND (recipientUid = ? OR recipientUid = '') ORDER BY createdAt DESC LIMIT 50");
        $stmt->execute([$coupleId, $user['uid']]);
        $pokes = $stmt->fetchAll();

        foreach ($pokes as &$p) {
            $p['read'] = (bool)$p['isRead'];
        }

        echo json_encode(['status' => 'success', 'pokes' => $pokes]);
        break;

    case 'sendPoke':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $poke = $input['poke'] ?? [];

        $id = generateId('poke_');
        $recipientUid = $user['partnerUid'] ?? '';

        $stmt = $pdo->prepare("INSERT INTO pokes (id, coupleId, senderUid, senderName, recipientUid, message, itemId, itemTitle, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $user['uid'],
            $user['displayName'],
            $recipientUid,
            $poke['message'] ?? '',
            $poke['itemId'] ?? '',
            $poke['itemTitle'] ?? ''
        ]);

        // Background Web Push Notification to partner's mobile device
        if (empty($recipientUid) && !empty($coupleId)) {
            $pStmt = $pdo->prepare("SELECT uid FROM users WHERE coupleId = ? AND uid != ? LIMIT 1");
            $pStmt->execute([$coupleId, $user['uid']]);
            $recipientUid = $pStmt->fetchColumn() ?: '';
        }

        if (!empty($recipientUid)) {
            $pokeTitle = !empty($poke['itemTitle']) ? ('یادآوری: ' . $poke['itemTitle']) : ('یادآوری از طرف ' . $user['displayName']);
            $pokeBody = !empty($poke['message']) ? $poke['message'] : ($user['displayName'] . ' یک یادآوری برای شما فرستاد.');
            sendPushToUser($pdo, $recipientUid, [
                'title' => $pokeTitle,
                'body' => $pokeBody,
                'isLovePing' => false,
                'tag' => 'toghrool_poke_' . time(),
                'url' => '/'
            ]);
        }

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    case 'markPokeRead':
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = trim($input['id'] ?? $_GET['id'] ?? '');

        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه مشخص نیست.']);
            exit();
        }

        $stmt = $pdo->prepare("UPDATE pokes SET isRead = 1 WHERE id = ? AND coupleId = ? AND recipientUid = ?");
        $stmt->execute([$id, $coupleId, $user['uid']]);

        echo json_encode(['status' => 'success']);
        break;

    // ----------------------------------------------------
    // PRIVATE EXPENSES & BUDGETS (USER-SCOPED ONLY)
    // ----------------------------------------------------
    case 'getExpenses':
        $user = requireAuth($pdo);
        $stmt = $pdo->prepare("SELECT * FROM private_expenses WHERE userId = ? ORDER BY date DESC, createdAt DESC");
        $stmt->execute([$user['uid']]);
        $expenses = $stmt->fetchAll();
        foreach ($expenses as &$exp) {
            $exp['amount'] = (float)$exp['amount'];
        }
        echo json_encode(['status' => 'success', 'expenses' => $expenses]);
        break;

    case 'addExpense':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $exp = $input['expense'] ?? [];
        $expAmount = validateFinanceAmount($exp['amount'] ?? null, false, false);
        $expCategory = cleanFinanceText($exp['category'] ?? '', 64);
        if ($expAmount === null || $expCategory === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'مبلغ معتبر (بزرگ‌تر از صفر) و دسته‌بندی هزینه الزامی است.']);
            exit();
        }
        $expType = in_array($exp['type'] ?? '', ['expense', 'income'], true) ? $exp['type'] : 'expense';
        $expDate = trim((string)($exp['date'] ?? date('Y-m-d')));
        if (!isValidIsoDate($expDate)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فرمت تاریخ نامعتبر است (YYYY-MM-DD).']);
            exit();
        }
        $expDesc = cleanFinanceText($exp['description'] ?? '', 1000);
        $dedupeHash = normalizeDedupeHash($exp['dedupeHash'] ?? null);
        $needsLabel = !empty($exp['needsLabel']) ? 1 : 0;
        $source = normalizeFinanceSource($exp['source'] ?? 'manual');

        if ($dedupeHash !== null) {
            $dupStmt = $pdo->prepare("SELECT id FROM private_expenses WHERE userId = ? AND dedupeHash = ? LIMIT 1");
            $dupStmt->execute([$user['uid'], $dedupeHash]);
            $dupRow = $dupStmt->fetch(PDO::FETCH_ASSOC);
            if ($dupRow) {
                echo json_encode(['status' => 'success', 'id' => $dupRow['id'], 'duplicate' => true]);
                break;
            }
        }

        $id = generateId('exp_');
        $stmt = $pdo->prepare("INSERT INTO private_expenses (id, userId, amount, category, description, date, type, dedupeHash, needsLabel, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $id,
            $user['uid'],
            $expAmount,
            $expCategory,
            $expDesc,
            $expDate,
            $expType,
            $dedupeHash,
            $needsLabel,
            $source
        ]);
        echo json_encode(['status' => 'success', 'id' => $id, 'duplicate' => false]);
        break;

    case 'deleteExpense':
        $user = requireAuth($pdo);
        $id = trim($input['id'] ?? $_GET['id'] ?? '');
        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه هزینه الزامی است.']);
            exit();
        }
        $stmt = $pdo->prepare("DELETE FROM private_expenses WHERE id = ? AND userId = ?");
        $stmt->execute([$id, $user['uid']]);
        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'تراکنش یافت نشد یا دسترسی ندارید.']);
            exit();
        }
        echo json_encode(['status' => 'success']);
        break;

    case 'getBudget':
        $user = requireAuth($pdo);
        $stmt = $pdo->prepare("SELECT * FROM private_budgets WHERE userId = ?");
        $stmt->execute([$user['uid']]);
        $row = $stmt->fetch();
        $budget = [
            'userId' => $user['uid'],
            'budgets' => [],
            'monthlyIncomeGoal' => 0
        ];
        if ($row) {
            $budget['budgets'] = !empty($row['budgets']) ? json_decode($row['budgets'], true) : [];
            $budget['monthlyIncomeGoal'] = (float)($row['monthlyIncomeGoal'] ?? 0);
        }
        echo json_encode(['status' => 'success', 'budget' => $budget]);
        break;

    case 'saveBudget':
        $user = requireAuth($pdo);
        $rawBudgets = $input['budgets'] ?? [];
        if (is_string($rawBudgets)) {
            $decodedBudgets = json_decode($rawBudgets, true);
            if (!is_array($decodedBudgets)) {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'message' => 'فرمت بودجه دسته‌بندی‌ها نامعتبر است.']);
                exit();
            }
            $rawBudgets = $decodedBudgets;
        }
        if (!is_array($rawBudgets)) {
            $rawBudgets = [];
        }
        $cleanBudgets = [];
        foreach ($rawBudgets as $catKey => $catVal) {
            $cleanKey = cleanFinanceText((string)$catKey, 64);
            if ($cleanKey === '') continue;
            $numVal = validateFinanceAmount($catVal, true, false);
            $cleanBudgets[$cleanKey] = ($numVal !== null) ? $numVal : 0.0;
        }
        $goalRaw = $input['monthlyIncomeGoal'] ?? 0;
        $goalVal = validateFinanceAmount($goalRaw, true, false);
        if ($goalVal === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'هدف درآمد ماهانه نامعتبر است.']);
            exit();
        }
        $budgetsJson = json_encode($cleanBudgets, JSON_UNESCAPED_UNICODE);
        $stmt = $pdo->prepare("INSERT INTO private_budgets (userId, budgets, monthlyIncomeGoal, updatedAt) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE budgets = VALUES(budgets), monthlyIncomeGoal = VALUES(monthlyIncomeGoal), updatedAt = NOW()");
        $stmt->execute([$user['uid'], $budgetsJson, $goalVal]);
        echo json_encode(['status' => 'success']);
        break;

    // ----------------------------------------------------
    // SHARED COUPLE FINANCE, SAVING JARS, RECURRING BILLS & PRIVACY
    // ----------------------------------------------------
    case 'getSharedFinanceBundle':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];

        $txStmt = $pdo->prepare("SELECT * FROM couple_finance_transactions WHERE coupleId = ? ORDER BY date DESC, createdAt DESC");
        $txStmt->execute([$coupleId]);
        $sharedTransactions = $txStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($sharedTransactions as &$stx) {
            $stx['amount'] = (float)$stx['amount'];
            $stx['payerSharePercent'] = (int)$stx['payerSharePercent'];
            $stx['isSettled'] = !empty($stx['isSettled']);
        }
        unset($stx);

        $contribStmt = $pdo->prepare("SELECT * FROM couple_goal_contributions WHERE coupleId = ? ORDER BY date DESC, createdAt DESC");
        $contribStmt->execute([$coupleId]);
        $allContribs = $contribStmt->fetchAll(PDO::FETCH_ASSOC);
        $contribsByGoal = [];
        foreach ($allContribs as $c) {
            $c['amount'] = (float)$c['amount'];
            $contribsByGoal[$c['goalId']][] = $c;
        }

        $goalStmt = $pdo->prepare("SELECT * FROM couple_saving_goals WHERE coupleId = ? ORDER BY isCompleted ASC, createdAt DESC");
        $goalStmt->execute([$coupleId]);
        $savingGoals = $goalStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($savingGoals as &$g) {
            $g['targetAmount'] = (float)$g['targetAmount'];
            $g['currentAmount'] = (float)$g['currentAmount'];
            $g['isCompleted'] = !empty($g['isCompleted']);
            $g['contributions'] = $contribsByGoal[$g['id']] ?? [];
        }
        unset($g);

        $billStmt = $pdo->prepare("SELECT * FROM couple_recurring_bills WHERE isActive = 1 AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal')) ORDER BY dueDay ASC, createdAt DESC");
        $billStmt->execute([$coupleId, $myUid]);
        $recurringBills = $billStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($recurringBills as &$rb) {
            $rb['amount'] = (float)$rb['amount'];
            $rb['dueDay'] = (int)$rb['dueDay'];
            $rb['isActive'] = !empty($rb['isActive']);
            $decodedPaid = !empty($rb['paidMonths']) ? json_decode($rb['paidMonths'], true) : [];
            $rb['paidMonths'] = is_array($decodedPaid) ? $decodedPaid : [];
        }
        unset($rb);

        $shareStmt = $pdo->prepare("SELECT * FROM couple_finance_sharing WHERE coupleId = ? ORDER BY updatedAt DESC");
        $shareStmt->execute([$coupleId]);
        $shareRows = $shareStmt->fetchAll(PDO::FETCH_ASSOC);

        $myShareRow = null;
        $partnerShareRow = null;
        $coupleSharedBudget = 0.0;
        $coupleSharedCats = [];

        foreach ($shareRows as $sr) {
            if ($sr['userId'] === $myUid) {
                $myShareRow = $sr;
            } else {
                $partnerShareRow = $sr;
            }
            if ((float)($sr['sharedMonthlyBudget'] ?? 0) > 0 && $coupleSharedBudget <= 0) {
                $coupleSharedBudget = (float)$sr['sharedMonthlyBudget'];
            }
            if (!empty($sr['sharedCategoryBudgets']) && empty($coupleSharedCats)) {
                $decCats = json_decode($sr['sharedCategoryBudgets'], true);
                if (is_array($decCats)) {
                    $coupleSharedCats = $decCats;
                }
            }
        }

        $mySharing = [
            'userId' => $myUid,
            'coupleId' => $coupleId,
            'shareNetSavings' => !empty($myShareRow['shareNetSavings']),
            'shareMonthlyBudgetPct' => !empty($myShareRow['shareMonthlyBudgetPct']),
            'sharePersonalIncome' => !empty($myShareRow['sharePersonalIncome']),
            'sharedMonthlyBudget' => $myShareRow ? max((float)$myShareRow['sharedMonthlyBudget'], $coupleSharedBudget) : $coupleSharedBudget,
            'sharedCategoryBudgets' => (!empty($myShareRow['sharedCategoryBudgets']) ? (json_decode($myShareRow['sharedCategoryBudgets'], true) ?: $coupleSharedCats) : $coupleSharedCats)
        ];

        $partnerUid = $user['partnerUid'] ?? ($partnerShareRow['userId'] ?? '');
        $partnerName = 'پارتنر';
        if ($partnerUid) {
            $pUserStmt = $pdo->prepare("SELECT uid, displayName FROM users WHERE uid = ? LIMIT 1");
            $pUserStmt->execute([$partnerUid]);
            $pUserRow = $pUserStmt->fetch(PDO::FETCH_ASSOC);
            if ($pUserRow && !empty($pUserRow['displayName'])) {
                $partnerName = $pUserRow['displayName'];
            }
        } else {
            $pUserStmt = $pdo->prepare("SELECT uid, displayName FROM users WHERE coupleId = ? AND uid != ? LIMIT 1");
            $pUserStmt->execute([$coupleId, $myUid]);
            $pUserRow = $pUserStmt->fetch(PDO::FETCH_ASSOC);
            if ($pUserRow) {
                $partnerUid = $pUserRow['uid'];
                if (!empty($pUserRow['displayName'])) {
                    $partnerName = $pUserRow['displayName'];
                }
            }
        }

        $pShareNet = !empty($partnerShareRow['shareNetSavings']);
        $pSharePct = !empty($partnerShareRow['shareMonthlyBudgetPct']);
        $pShareInc = !empty($partnerShareRow['sharePersonalIncome']);
        $hasSharedAny = ($pShareNet || $pSharePct || $pShareInc) && !empty($partnerUid);

        $partnerSnapshot = [
            'partnerName' => $partnerName,
            'hasSharedAny' => $hasSharedAny,
            'shareNetSavings' => $pShareNet,
            'shareMonthlyBudgetPct' => $pSharePct,
            'sharePersonalIncome' => $pShareInc,
            'netSavings' => null,
            'monthlyBudgetPct' => null,
            'monthlyIncome' => null,
            'monthlySavingsRate' => null
        ];

        if ($hasSharedAny) {
            $monthStart = trim($input['monthStart'] ?? $_GET['monthStart'] ?? '');
            $monthEnd = trim($input['monthEnd'] ?? $_GET['monthEnd'] ?? '');
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $monthStart) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $monthEnd)) {
                $pExpStmt = $pdo->prepare("SELECT amount, type FROM private_expenses WHERE userId = ? AND date >= ? AND date <= ?");
                $pExpStmt->execute([$partnerUid, $monthStart, $monthEnd]);
            } else {
                $pExpStmt = $pdo->prepare("SELECT amount, type FROM private_expenses WHERE userId = ? AND date >= DATE_SUB(CURDATE(), INTERVAL 31 DAY)");
                $pExpStmt->execute([$partnerUid]);
            }
            $pExpenses = $pExpStmt->fetchAll(PDO::FETCH_ASSOC);
            $pInc = 0.0;
            $pExp = 0.0;
            foreach ($pExpenses as $pe) {
                if (($pe['type'] ?? 'expense') === 'income') {
                    $pInc += (float)$pe['amount'];
                } else {
                    $pExp += (float)$pe['amount'];
                }
            }
            if ($pShareNet) {
                $partnerSnapshot['netSavings'] = round($pInc - $pExp);
                $partnerSnapshot['monthlySavingsRate'] = $pInc > 0 ? round((($pInc - $pExp) / $pInc) * 100) : 0;
            }
            if ($pShareInc) {
                $partnerSnapshot['monthlyIncome'] = round($pInc);
            }
            if ($pSharePct) {
                $pbStmt = $pdo->prepare("SELECT budgets FROM private_budgets WHERE userId = ? LIMIT 1");
                $pbStmt->execute([$partnerUid]);
                $pbRow = $pbStmt->fetch(PDO::FETCH_ASSOC);
                $totalLimit = 0.0;
                if ($pbRow && !empty($pbRow['budgets'])) {
                    $decodedBudgets = json_decode($pbRow['budgets'], true);
                    if (is_array($decodedBudgets)) {
                        foreach ($decodedBudgets as $limVal) {
                            $totalLimit += (float)$limVal;
                        }
                    }
                }
                if ($totalLimit > 0) {
                    $partnerSnapshot['monthlyBudgetPct'] = min(100, (int)round(($pExp / $totalLimit) * 100));
                } else {
                    $partnerSnapshot['monthlyBudgetPct'] = $pInc > 0 ? min(100, (int)round(($pExp / $pInc) * 100)) : 0;
                }
            }
        }

        echo json_encode([
            'status' => 'success',
            'sharedTransactions' => $sharedTransactions,
            'savingGoals' => $savingGoals,
            'recurringBills' => $recurringBills,
            'mySharing' => $mySharing,
            'partnerSnapshot' => $partnerSnapshot
        ]);
        break;

    case 'addSharedTransaction':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $tx = $input['transaction'] ?? [];
        $amount = validateFinanceAmount($tx['amount'] ?? null, false, false);
        $category = cleanFinanceText($tx['category'] ?? '', 64);
        if ($amount === null || $category === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'مبلغ معتبر و دسته‌بندی الزامی است.']);
            exit();
        }
        $txType = in_array($tx['type'] ?? '', ['expense', 'income', 'settlement'], true) ? $tx['type'] : 'expense';
        $splitMode = in_array($tx['splitMode'] ?? '', ['equal', 'custom', 'gift', 'shared_pot'], true) ? $tx['splitMode'] : 'equal';
        $payerSharePercent = max(0, min(100, (int)($tx['payerSharePercent'] ?? 50)));

        $members = getVerifiedCoupleMembers($pdo, $user);
        $paidByUid = trim((string)($tx['paidByUid'] ?? $user['uid']));
        if (!array_key_exists($paidByUid, $members)) {
            http_response_code(403);
            echo json_encode(['status' => 'error', 'message' => 'پرداخت‌کننده باید یکی از اعضای همین زوج باشد.']);
            exit();
        }
        $paidByName = $members[$paidByUid];

        $description = cleanFinanceText($tx['description'] ?? '', 1000);
        $dateStr = trim((string)($tx['date'] ?? date('Y-m-d')));
        if (!isValidIsoDate($dateStr)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فرمت تاریخ نامعتبر است (YYYY-MM-DD).']);
            exit();
        }
        $isSettled = !empty($tx['isSettled']) ? 1 : 0;
        $dedupeHash = normalizeDedupeHash($tx['dedupeHash'] ?? null);
        $needsLabel = !empty($tx['needsLabel']) ? 1 : 0;
        $source = normalizeFinanceSource($tx['source'] ?? 'manual');

        if ($dedupeHash !== null) {
            $dupStmt = $pdo->prepare("SELECT * FROM couple_finance_transactions WHERE coupleId = ? AND dedupeHash = ? LIMIT 1");
            $dupStmt->execute([$coupleId, $dedupeHash]);
            $dupRow = $dupStmt->fetch(PDO::FETCH_ASSOC);
            if ($dupRow) {
                $dupRow['amount'] = (float)$dupRow['amount'];
                $dupRow['payerSharePercent'] = (int)$dupRow['payerSharePercent'];
                $dupRow['isSettled'] = !empty($dupRow['isSettled']);
                echo json_encode(['status' => 'success', 'transaction' => $dupRow, 'duplicate' => true]);
                break;
            }
        }

        $id = generateId('stx_');
        $stmt = $pdo->prepare("INSERT INTO couple_finance_transactions (id, coupleId, createdByUid, createdByName, paidByUid, paidByName, amount, category, description, date, type, splitMode, payerSharePercent, isSettled, dedupeHash, needsLabel, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
        $stmt->execute([
            $id,
            $coupleId,
            $user['uid'],
            $user['displayName'],
            $paidByUid,
            $paidByName,
            $amount,
            $category,
            $description,
            $dateStr,
            $txType,
            $splitMode,
            $payerSharePercent,
            $isSettled,
            $dedupeHash,
            $needsLabel,
            $source
        ]);

        echo json_encode([
            'status' => 'success',
            'duplicate' => false,
            'transaction' => [
                'id' => $id,
                'coupleId' => $coupleId,
                'createdByUid' => $user['uid'],
                'createdByName' => $user['displayName'],
                'paidByUid' => $paidByUid,
                'paidByName' => $paidByName,
                'amount' => $amount,
                'category' => $category,
                'description' => $description,
                'date' => $dateStr,
                'type' => $txType,
                'splitMode' => $splitMode,
                'payerSharePercent' => $payerSharePercent,
                'isSettled' => (bool)$isSettled,
                'dedupeHash' => $dedupeHash,
                'needsLabel' => (bool)$needsLabel,
                'source' => $source,
                'createdAt' => date('Y-m-d H:i:s')
            ]
        ]);
        break;

    case 'deleteSharedTransaction':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = trim($input['id'] ?? $_GET['id'] ?? '');
        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه تراکنش الزامی است.']);
            exit();
        }
        $stmt = $pdo->prepare("DELETE FROM couple_finance_transactions WHERE id = ? AND coupleId = ?");
        $stmt->execute([$id, $coupleId]);
        if ($stmt->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'تراکنش مشترک یافت نشد.']);
            exit();
        }
        echo json_encode(['status' => 'success']);
        break;

    case 'settleCoupleBalance':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];

        $loggedSettlement = null;
        $recordSettlement = !empty($input['recordSettlement']);
        $settleAmount = $recordSettlement ? validateFinanceAmount($input['amount'] ?? null, false, false) : 0.0;
        if ($recordSettlement && $settleAmount === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'مبلغ تسویه نامعتبر است.']);
            exit();
        }
        $dateStr = trim((string)($input['date'] ?? date('Y-m-d')));
        if ($recordSettlement && !isValidIsoDate($dateStr)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فرمت تاریخ تسویه نامعتبر است.']);
            exit();
        }
        if ($recordSettlement) {
            $members = getVerifiedCoupleMembers($pdo, $user);
            $paidByUid = trim((string)($input['paidByUid'] ?? $user['uid']));
            if (!array_key_exists($paidByUid, $members)) {
                http_response_code(403);
                echo json_encode(['status' => 'error', 'message' => 'پرداخت‌کننده باید یکی از اعضای همین زوج باشد.']);
                exit();
            }
            $paidByName = $members[$paidByUid];
        }

        $pdo->prepare("UPDATE couple_finance_transactions SET isSettled = 1 WHERE coupleId = ? AND isSettled = 0")->execute([$coupleId]);

        if ($recordSettlement && $settleAmount > 0) {
            $sid = generateId('stl_');
            $desc = cleanFinanceText($input['description'] ?? 'تسویه دوستانه ✨', 500) ?: 'تسویه دوستانه ✨';
            $stmt = $pdo->prepare("INSERT INTO couple_finance_transactions (id, coupleId, createdByUid, createdByName, paidByUid, paidByName, amount, category, description, date, type, splitMode, payerSharePercent, isSettled, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, 'متفرقه', ?, ?, 'settlement', 'equal', 50, 1, 'manual', NOW())");
            $stmt->execute([$sid, $coupleId, $user['uid'], $user['displayName'], $paidByUid, $paidByName, $settleAmount, $desc, $dateStr]);
            $loggedSettlement = [
                'id' => $sid,
                'coupleId' => $coupleId,
                'createdByUid' => $user['uid'],
                'createdByName' => $user['displayName'],
                'paidByUid' => $paidByUid,
                'paidByName' => $paidByName,
                'amount' => $settleAmount,
                'category' => 'متفرقه',
                'description' => $desc,
                'date' => $dateStr,
                'type' => 'settlement',
                'splitMode' => 'equal',
                'payerSharePercent' => 50,
                'isSettled' => true,
                'source' => 'manual',
                'createdAt' => date('Y-m-d H:i:s')
            ];
        }

        echo json_encode(['status' => 'success', 'settlement' => $loggedSettlement]);
        break;

    case 'saveSavingGoal':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $goalData = $input['goal'] ?? [];
        $goalId = cleanFinanceText($goalData['id'] ?? '', 64);
        $title = cleanFinanceText($goalData['title'] ?? '', 200);
        $targetAmount = validateFinanceAmount($goalData['targetAmount'] ?? null, false, false);
        if ($title === '' || $targetAmount === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'عنوان قلک و مبلغ هدف معتبر الزامی است.']);
            exit();
        }
        $emoji = cleanFinanceText($goalData['emoji'] ?? '🐷', 16) ?: '🐷';
        $colorTheme = in_array($goalData['colorTheme'] ?? '', ['lavender', 'pink', 'mint', 'yellow', 'sky'], true) ? $goalData['colorTheme'] : 'lavender';
        $targetDateRaw = !empty($goalData['targetDate']) ? trim((string)$goalData['targetDate']) : '';
        $targetDate = null;
        if ($targetDateRaw !== '') {
            if (!isValidIsoDate($targetDateRaw)) {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'message' => 'فرمت تاریخ هدف نامعتبر است (YYYY-MM-DD).']);
                exit();
            }
            $targetDate = $targetDateRaw;
        }
        $wishlistItemId = !empty($goalData['wishlistItemId']) ? cleanFinanceText($goalData['wishlistItemId'], 64) : null;
        if ($wishlistItemId !== null) {
            $wlStmt = $pdo->prepare("SELECT id FROM wishlist WHERE id = ? AND coupleId = ? LIMIT 1");
            $wlStmt->execute([$wishlistItemId, $coupleId]);
            if (!$wlStmt->fetch()) {
                http_response_code(403);
                echo json_encode(['status' => 'error', 'message' => 'آیتم ویش‌لیست یافت نشد یا متعلق به این زوج نیست.']);
                exit();
            }
        }

        if ($goalId) {
            $check = $pdo->prepare("SELECT * FROM couple_saving_goals WHERE id = ? AND coupleId = ? LIMIT 1");
            $check->execute([$goalId, $coupleId]);
            $existing = $check->fetch(PDO::FETCH_ASSOC);
            if (!$existing) {
                http_response_code(404);
                echo json_encode(['status' => 'error', 'message' => 'قلک هدف یافت نشد.']);
                exit();
            }
            $currAmt = (float)$existing['currentAmount'];
            $isComp = $currAmt >= $targetAmount ? 1 : 0;
            $upd = $pdo->prepare("UPDATE couple_saving_goals SET title = ?, emoji = ?, colorTheme = ?, targetAmount = ?, targetDate = ?, wishlistItemId = ?, isCompleted = ? WHERE id = ? AND coupleId = ?");
            $upd->execute([$title, $emoji, $colorTheme, $targetAmount, $targetDate, $wishlistItemId, $isComp, $goalId, $coupleId]);

            $cStmt = $pdo->prepare("SELECT * FROM couple_goal_contributions WHERE goalId = ? AND coupleId = ? ORDER BY date DESC, createdAt DESC");
            $cStmt->execute([$goalId, $coupleId]);
            $contribs = $cStmt->fetchAll(PDO::FETCH_ASSOC);
            foreach ($contribs as &$cr) {
                $cr['amount'] = (float)$cr['amount'];
            }
            unset($cr);

            echo json_encode([
                'status' => 'success',
                'goal' => [
                    'id' => $goalId,
                    'coupleId' => $coupleId,
                    'title' => $title,
                    'emoji' => $emoji,
                    'colorTheme' => $colorTheme,
                    'targetAmount' => $targetAmount,
                    'currentAmount' => $currAmt,
                    'targetDate' => $targetDate,
                    'wishlistItemId' => $wishlistItemId,
                    'isCompleted' => (bool)$isComp,
                    'createdByUid' => $existing['createdByUid'],
                    'contributions' => $contribs,
                    'createdAt' => $existing['createdAt']
                ]
            ]);
        } else {
            $newId = generateId('goal_');
            $initialAmount = max(0, (float)($goalData['currentAmount'] ?? 0));
            $isComp = $initialAmount >= $targetAmount ? 1 : 0;
            $ins = $pdo->prepare("INSERT INTO couple_saving_goals (id, coupleId, title, emoji, colorTheme, targetAmount, currentAmount, targetDate, wishlistItemId, isCompleted, createdByUid, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
            $ins->execute([$newId, $coupleId, $title, $emoji, $colorTheme, $targetAmount, $initialAmount, $targetDate, $wishlistItemId, $isComp, $user['uid']]);

            $contribs = [];
            if ($initialAmount > 0) {
                $cid = generateId('gcon_');
                $todayIso = date('Y-m-d');
                $pdo->prepare("INSERT INTO couple_goal_contributions (id, goalId, coupleId, userId, userName, amount, note, date, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'موجودی اولیه', ?, NOW())")->execute([$cid, $newId, $coupleId, $user['uid'], $user['displayName'], $initialAmount, $todayIso]);
                $contribs[] = [
                    'id' => $cid,
                    'goalId' => $newId,
                    'coupleId' => $coupleId,
                    'userId' => $user['uid'],
                    'userName' => $user['displayName'],
                    'amount' => $initialAmount,
                    'note' => 'موجودی اولیه',
                    'date' => $todayIso
                ];
            }

            echo json_encode([
                'status' => 'success',
                'goal' => [
                    'id' => $newId,
                    'coupleId' => $coupleId,
                    'title' => $title,
                    'emoji' => $emoji,
                    'colorTheme' => $colorTheme,
                    'targetAmount' => $targetAmount,
                    'currentAmount' => $initialAmount,
                    'targetDate' => $targetDate,
                    'wishlistItemId' => $wishlistItemId,
                    'isCompleted' => (bool)$isComp,
                    'createdByUid' => $user['uid'],
                    'contributions' => $contribs,
                    'createdAt' => date('Y-m-d H:i:s')
                ]
            ]);
        }
        break;

    case 'deleteSavingGoal':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = trim($input['id'] ?? $_GET['id'] ?? '');
        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه قلک الزامی است.']);
            exit();
        }
        $pdo->prepare("DELETE FROM couple_goal_contributions WHERE goalId = ? AND coupleId = ?")->execute([$id, $coupleId]);
        $del = $pdo->prepare("DELETE FROM couple_saving_goals WHERE id = ? AND coupleId = ?");
        $del->execute([$id, $coupleId]);
        if ($del->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'قلک هدف یافت نشد.']);
            exit();
        }
        echo json_encode(['status' => 'success']);
        break;

    case 'contributeSavingGoal':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $goalId = cleanFinanceText($input['goalId'] ?? '', 64);
        $amount = validateFinanceAmount($input['amount'] ?? null, false, true);
        $note = cleanFinanceText($input['note'] ?? '', 255);
        $dateStr = trim((string)($input['date'] ?? date('Y-m-d')));

        if ($goalId === '' || $amount === null || !isValidIsoDate($dateStr)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه قلک، مبلغ معتبر و تاریخ معتبر الزامی است.']);
            exit();
        }

        $pdo->beginTransaction();
        try {
            $gStmt = $pdo->prepare("SELECT * FROM couple_saving_goals WHERE id = ? AND coupleId = ? LIMIT 1 FOR UPDATE");
            $gStmt->execute([$goalId, $coupleId]);
            $gRow = $gStmt->fetch(PDO::FETCH_ASSOC);
            if (!$gRow) {
                $pdo->rollBack();
                http_response_code(404);
                echo json_encode(['status' => 'error', 'message' => 'قلک هدف یافت نشد.']);
                exit();
            }

            $cid = generateId('gcon_');
            $pdo->prepare("INSERT INTO couple_goal_contributions (id, goalId, coupleId, userId, userName, amount, note, date, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())")
                ->execute([$cid, $goalId, $coupleId, $user['uid'], $user['displayName'], $amount, $note, $dateStr]);

            $newAmount = max(0.0, (float)$gRow['currentAmount'] + $amount);
            $targetAmt = (float)$gRow['targetAmount'];
            $isComp = ($targetAmt > 0 && $newAmount >= $targetAmt) ? 1 : 0;

            $pdo->prepare("UPDATE couple_saving_goals SET currentAmount = ?, isCompleted = ? WHERE id = ? AND coupleId = ?")
                ->execute([$newAmount, $isComp, $goalId, $coupleId]);

            $pdo->commit();

            $contribution = [
                'id' => $cid,
                'goalId' => $goalId,
                'coupleId' => $coupleId,
                'userId' => $user['uid'],
                'userName' => $user['displayName'],
                'amount' => $amount,
                'note' => $note,
                'date' => $dateStr,
                'createdAt' => date('Y-m-d H:i:s')
            ];

            $cStmt = $pdo->prepare("SELECT * FROM couple_goal_contributions WHERE goalId = ? AND coupleId = ? ORDER BY date DESC, createdAt DESC");
            $cStmt->execute([$goalId, $coupleId]);
            $contribs = $cStmt->fetchAll(PDO::FETCH_ASSOC);
            foreach ($contribs as &$cr) {
                $cr['amount'] = (float)$cr['amount'];
            }
            unset($cr);

            echo json_encode([
                'status' => 'success',
                'contribution' => $contribution,
                'goal' => [
                    'id' => $gRow['id'],
                    'coupleId' => $coupleId,
                    'title' => $gRow['title'],
                    'emoji' => $gRow['emoji'],
                    'colorTheme' => $gRow['colorTheme'],
                    'targetAmount' => $targetAmt,
                    'currentAmount' => $newAmount,
                    'targetDate' => $gRow['targetDate'],
                    'wishlistItemId' => $gRow['wishlistItemId'],
                    'isCompleted' => (bool)$isComp,
                    'createdByUid' => $gRow['createdByUid'],
                    'contributions' => $contribs,
                    'createdAt' => $gRow['createdAt']
                ]
            ]);
        } catch (Exception $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'خطا در ثبت واریز قلک.']);
        }
        break;

    case 'saveRecurringBill':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $bill = $input['bill'] ?? [];
        $billId = cleanFinanceText($bill['id'] ?? '', 64);
        $scope = ($bill['scope'] ?? 'shared') === 'personal' ? 'personal' : 'shared';
        $title = cleanFinanceText($bill['title'] ?? '', 200);
        $category = cleanFinanceText($bill['category'] ?? 'قبوض و اجاره خانه', 64) ?: 'قبوض و اجاره خانه';
        $amount = validateFinanceAmount($bill['amount'] ?? null, false, false);
        $dueDay = max(1, min(31, (int)($bill['dueDay'] ?? 1)));

        if ($title === '' || $amount === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'عنوان قسط و مبلغ معتبر الزامی است.']);
            exit();
        }

        if ($billId !== '') {
            // Verify ownership BEFORE updating or returning data (prevents IDOR read/write)
            $ownStmt = $pdo->prepare("SELECT * FROM couple_recurring_bills WHERE id = ? AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal')) LIMIT 1");
            $ownStmt->execute([$billId, $coupleId, $user['uid']]);
            $existingBill = $ownStmt->fetch(PDO::FETCH_ASSOC);
            if (!$existingBill) {
                http_response_code(404);
                echo json_encode(['status' => 'error', 'message' => 'قسط یا تعهد یافت نشد یا دسترسی ندارید.']);
                exit();
            }
            $upd = $pdo->prepare("UPDATE couple_recurring_bills SET scope = ?, title = ?, category = ?, amount = ?, dueDay = ? WHERE id = ? AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal'))");
            $upd->execute([$scope, $title, $category, $amount, $dueDay, $billId, $coupleId, $user['uid']]);

            $sel = $pdo->prepare("SELECT * FROM couple_recurring_bills WHERE id = ? AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal')) LIMIT 1");
            $sel->execute([$billId, $coupleId, $user['uid']]);
            $row = $sel->fetch(PDO::FETCH_ASSOC);
            if (!$row) {
                http_response_code(404);
                echo json_encode(['status' => 'error', 'message' => 'قسط یا تعهد یافت نشد.']);
                exit();
            }
            $row['amount'] = (float)$row['amount'];
            $row['dueDay'] = (int)$row['dueDay'];
            $row['isActive'] = !empty($row['isActive']);
            $row['paidMonths'] = !empty($row['paidMonths']) ? (json_decode($row['paidMonths'], true) ?: []) : [];
            echo json_encode(['status' => 'success', 'bill' => $row]);
        } else {
            $newId = generateId('bill_');
            $ins = $pdo->prepare("INSERT INTO couple_recurring_bills (id, coupleId, userId, scope, title, category, amount, dueDay, paidMonths, isActive, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', 1, NOW())");
            $ins->execute([$newId, $coupleId, $user['uid'], $scope, $title, $category, $amount, $dueDay]);
            echo json_encode([
                'status' => 'success',
                'bill' => [
                    'id' => $newId,
                    'coupleId' => $coupleId,
                    'userId' => $user['uid'],
                    'scope' => $scope,
                    'title' => $title,
                    'category' => $category,
                    'amount' => $amount,
                    'dueDay' => $dueDay,
                    'paidMonths' => [],
                    'isActive' => true
                ]
            ]);
        }
        break;

    case 'toggleRecurringBillPaid':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $billId = trim($input['id'] ?? '');
        $monthKey = trim($input['monthKey'] ?? '');
        $alsoLog = !empty($input['alsoLogTransaction']);
        $dateStr = trim((string)($input['date'] ?? date('Y-m-d')));

        if (!$billId || !preg_match('/^\d{4}-\d{2}$/', $monthKey) || !isValidIsoDate($dateStr)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه قسط، ماه و تاریخ معتبر الزامی است.']);
            exit();
        }

        $sel = $pdo->prepare("SELECT * FROM couple_recurring_bills WHERE id = ? AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal')) LIMIT 1");
        $sel->execute([$billId, $coupleId, $user['uid']]);
        $row = $sel->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'قسط یافت نشد یا دسترسی ندارید.']);
            exit();
        }

        $paidMonths = !empty($row['paidMonths']) ? json_decode($row['paidMonths'], true) : [];
        if (!is_array($paidMonths)) $paidMonths = [];

        $justMarkedPaid = false;
        if (in_array($monthKey, $paidMonths, true)) {
            $paidMonths = array_values(array_diff($paidMonths, [$monthKey]));
        } else {
            $paidMonths[] = $monthKey;
            $justMarkedPaid = true;
        }

        $pdo->prepare("UPDATE couple_recurring_bills SET paidMonths = ? WHERE id = ?")
            ->execute([json_encode($paidMonths, JSON_UNESCAPED_UNICODE), $billId]);

        $loggedTransaction = null;
        if ($justMarkedPaid && $alsoLog) {
            $billAmt = (float)$row['amount'];
            $billCat = $row['category'];
            $billDesc = $row['title'] . ' (تعهد ماهانه)';
            if ($row['scope'] === 'shared') {
                $txId = generateId('stx_');
                $pdo->prepare("INSERT INTO couple_finance_transactions (id, coupleId, createdByUid, createdByName, paidByUid, paidByName, amount, category, description, date, type, splitMode, payerSharePercent, isSettled, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'expense', 'equal', 50, 0, NOW())")
                    ->execute([$txId, $coupleId, $user['uid'], $user['displayName'], $user['uid'], $user['displayName'], $billAmt, $billCat, $billDesc, $dateStr]);
                $loggedTransaction = [
                    'scope' => 'shared',
                    'transaction' => [
                        'id' => $txId,
                        'coupleId' => $coupleId,
                        'createdByUid' => $user['uid'],
                        'createdByName' => $user['displayName'],
                        'paidByUid' => $user['uid'],
                        'paidByName' => $user['displayName'],
                        'amount' => $billAmt,
                        'category' => $billCat,
                        'description' => $billDesc,
                        'date' => $dateStr,
                        'type' => 'expense',
                        'splitMode' => 'equal',
                        'payerSharePercent' => 50,
                        'isSettled' => false,
                        'createdAt' => date('Y-m-d H:i:s')
                    ]
                ];
            } else {
                $expId = generateId('exp_');
                $pdo->prepare("INSERT INTO private_expenses (id, userId, amount, category, description, date, type, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'expense', NOW())")
                    ->execute([$expId, $user['uid'], $billAmt, $billCat, $billDesc, $dateStr]);
                $loggedTransaction = [
                    'scope' => 'personal',
                    'transaction' => [
                        'id' => $expId,
                        'userId' => $user['uid'],
                        'amount' => $billAmt,
                        'category' => $billCat,
                        'description' => $billDesc,
                        'date' => $dateStr,
                        'type' => 'expense',
                        'createdAt' => date('Y-m-d H:i:s')
                    ]
                ];
            }
        }

        $row['amount'] = (float)$row['amount'];
        $row['dueDay'] = (int)$row['dueDay'];
        $row['isActive'] = !empty($row['isActive']);
        $row['paidMonths'] = $paidMonths;

        echo json_encode([
            'status' => 'success',
            'bill' => $row,
            'loggedTransaction' => $loggedTransaction
        ]);
        break;

    case 'deleteRecurringBill':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $id = trim($input['id'] ?? $_GET['id'] ?? '');
        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه قسط الزامی است.']);
            exit();
        }
        $del = $pdo->prepare("DELETE FROM couple_recurring_bills WHERE id = ? AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal'))");
        $del->execute([$id, $coupleId, $user['uid']]);
        if ($del->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'قسط یافت نشد یا دسترسی ندارید.']);
            exit();
        }
        echo json_encode(['status' => 'success']);
        break;

    case 'saveFinanceSharing':
        ensureFinanceCoupleSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $sharingInput = $input['sharing'] ?? $input;

        $shareNet = !empty($sharingInput['shareNetSavings']) ? 1 : 0;
        $sharePct = !empty($sharingInput['shareMonthlyBudgetPct']) ? 1 : 0;
        $shareInc = !empty($sharingInput['sharePersonalIncome']) ? 1 : 0;
        $sharedMonthlyBudget = validateFinanceAmount($sharingInput['sharedMonthlyBudget'] ?? 0, true, false);
        if ($sharedMonthlyBudget === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'سقف بودجه مشترک نامعتبر است.']);
            exit();
        }
        $rawSharedCats = $sharingInput['sharedCategoryBudgets'] ?? [];
        if (is_string($rawSharedCats)) {
            $decodedShared = json_decode($rawSharedCats, true);
            if (!is_array($decodedShared)) {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'message' => 'فرمت بودجه دسته‌بندی مشترک نامعتبر است.']);
                exit();
            }
            $rawSharedCats = $decodedShared;
        }
        $cleanSharedCats = [];
        if (is_array($rawSharedCats)) {
            foreach ($rawSharedCats as $ck => $cv) {
                $cleanK = cleanFinanceText((string)$ck, 64);
                if ($cleanK === '') continue;
                $v = validateFinanceAmount($cv, true, false);
                $cleanSharedCats[$cleanK] = ($v !== null) ? $v : 0.0;
            }
        }
        $sharedCatJson = json_encode($cleanSharedCats, JSON_UNESCAPED_UNICODE);

        $stmt = $pdo->prepare("INSERT INTO couple_finance_sharing (userId, coupleId, shareNetSavings, shareMonthlyBudgetPct, sharePersonalIncome, sharedMonthlyBudget, sharedCategoryBudgets, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE coupleId = VALUES(coupleId), shareNetSavings = VALUES(shareNetSavings), shareMonthlyBudgetPct = VALUES(shareMonthlyBudgetPct), sharePersonalIncome = VALUES(sharePersonalIncome), sharedMonthlyBudget = VALUES(sharedMonthlyBudget), sharedCategoryBudgets = VALUES(sharedCategoryBudgets), updatedAt = NOW()");
        $stmt->execute([$user['uid'], $coupleId, $shareNet, $sharePct, $shareInc, $sharedMonthlyBudget, $sharedCatJson]);

        // Keep shared couple budgets unified for both partners while preserving each user's privacy toggles
        $pdo->prepare("UPDATE couple_finance_sharing SET sharedMonthlyBudget = ?, sharedCategoryBudgets = ? WHERE coupleId = ?")
            ->execute([$sharedMonthlyBudget, $sharedCatJson, $coupleId]);

        echo json_encode([
            'status' => 'success',
            'sharing' => [
                'userId' => $user['uid'],
                'coupleId' => $coupleId,
                'shareNetSavings' => (bool)$shareNet,
                'shareMonthlyBudgetPct' => (bool)$sharePct,
                'sharePersonalIncome' => (bool)$shareInc,
                'sharedMonthlyBudget' => $sharedMonthlyBudget,
                'sharedCategoryBudgets' => json_decode($sharedCatJson, true) ?: []
            ]
        ]);
        break;

    // ----------------------------------------------------
    // SMART FINANCE PLANNING, RECONCILIATION, BATCH & MERCHANT RULES (PHASE 2)
    // ----------------------------------------------------
    case 'getFinanceSettings':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $settings = getOrInitFinanceSettings($pdo, $user['uid']);
        echo json_encode(['status' => 'success', 'settings' => $settings]);
        break;

    case 'saveFinanceSettings':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $sIn = $input['settings'] ?? $input;
        $existing = getOrInitFinanceSettings($pdo, $user['uid']);

        $paydayDay = isset($sIn['paydayDay']) ? max(1, min(31, (int)$sIn['paydayDay'])) : $existing['paydayDay'];
        $paydayCalendar = isset($sIn['paydayCalendar'])
            ? (($sIn['paydayCalendar'] === 'gregorian') ? 'gregorian' : 'jalali')
            : $existing['paydayCalendar'];
        $incomeMode = isset($sIn['incomeMode'])
            ? (($sIn['incomeMode'] === 'variable') ? 'variable' : 'fixed')
            : $existing['incomeMode'];
        $fixedIncome = array_key_exists('fixedMonthlyIncome', $sIn)
            ? validateFinanceAmount($sIn['fixedMonthlyIncome'], true, false)
            : $existing['fixedMonthlyIncome'];
        $emergencyReserve = array_key_exists('emergencyReserve', $sIn)
            ? validateFinanceAmount($sIn['emergencyReserve'], true, false)
            : $existing['emergencyReserve'];
        $plannedSavings = array_key_exists('plannedMonthlySavings', $sIn)
            ? validateFinanceAmount($sIn['plannedMonthlySavings'], true, false)
            : $existing['plannedMonthlySavings'];
        if ($fixedIncome === null || $emergencyReserve === null || $plannedSavings === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'مقادیر عددی تنظیمات مالی نامعتبر هستند.']);
            exit();
        }
        $lastBalance = $existing['lastBalanceAmount'];
        $lastBalanceDate = $existing['lastBalanceDate'];
        if (array_key_exists('lastBalanceAmount', $sIn)) {
            if ($sIn['lastBalanceAmount'] === null || $sIn['lastBalanceAmount'] === '') {
                $lastBalance = null;
                $lastBalanceDate = null;
            } else {
                $lb = validateFinanceAmount($sIn['lastBalanceAmount'], true, false);
                if ($lb === null) {
                    http_response_code(400);
                    echo json_encode(['status' => 'error', 'message' => 'موجودی ثبت‌شده نامعتبر است.']);
                    exit();
                }
                $lastBalance = $lb;
                $lbDate = trim((string)($sIn['lastBalanceDate'] ?? tgTehranTodayIso()));
                if (!isValidIsoDate($lbDate)) {
                    http_response_code(400);
                    echo json_encode(['status' => 'error', 'message' => 'فرمت تاریخ موجودی نامعتبر است.']);
                    exit();
                }
                $lastBalanceDate = $lbDate;
            }
        }
        $digestEnabled = array_key_exists('digestEnabled', $sIn) ? (!empty($sIn['digestEnabled']) ? 1 : 0) : ($existing['digestEnabled'] ? 1 : 0);
        $digestHour = array_key_exists('digestHour', $sIn) ? max(0, min(23, (int)$sIn['digestHour'])) : $existing['digestHour'];

        $stmt = $pdo->prepare("INSERT INTO finance_settings (userId, paydayDay, paydayCalendar, incomeMode, fixedMonthlyIncome, lastBalanceAmount, lastBalanceDate, emergencyReserve, plannedMonthlySavings, digestEnabled, digestHour, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
            ON DUPLICATE KEY UPDATE
                paydayDay = VALUES(paydayDay),
                paydayCalendar = VALUES(paydayCalendar),
                incomeMode = VALUES(incomeMode),
                fixedMonthlyIncome = VALUES(fixedMonthlyIncome),
                lastBalanceAmount = VALUES(lastBalanceAmount),
                lastBalanceDate = VALUES(lastBalanceDate),
                emergencyReserve = VALUES(emergencyReserve),
                plannedMonthlySavings = VALUES(plannedMonthlySavings),
                digestEnabled = VALUES(digestEnabled),
                digestHour = VALUES(digestHour),
                updatedAt = NOW()");
        $stmt->execute([
            $user['uid'],
            $paydayDay,
            $paydayCalendar,
            $incomeMode,
            $fixedIncome,
            $lastBalance,
            $lastBalanceDate,
            $emergencyReserve,
            $plannedSavings,
            $digestEnabled,
            $digestHour
        ]);

        echo json_encode([
            'status' => 'success',
            'settings' => getOrInitFinanceSettings($pdo, $user['uid'])
        ]);
        break;

    case 'getFinanceSmartOverview':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : null;
        $todayIso = tgTehranTodayIso();
        $settings = getOrInitFinanceSettings($pdo, $uid);
        $cycle = computePaydayCycle($settings['paydayDay'], $settings['paydayCalendar'], $todayIso);

        // Personal totals for active payday cycle
        $pStmt = $pdo->prepare("SELECT amount, type, source, needsLabel FROM private_expenses WHERE userId = ? AND date >= ? AND date <= ?");
        $pStmt->execute([$uid, $cycle['cycleStart'], $cycle['cycleEnd']]);
        $pIncome = 0.0;
        $pExpense = 0.0;
        $balanceAdjustExpense = 0.0;
        while ($row = $pStmt->fetch(PDO::FETCH_ASSOC)) {
            $amt = (float)$row['amount'];
            if (($row['type'] ?? 'expense') === 'income') {
                $pIncome += $amt;
            } else {
                $pExpense += $amt;
                if (($row['source'] ?? '') === 'balance_adjust') {
                    $balanceAdjustExpense += $amt;
                }
            }
        }

        // Unlabeled counts across all dates (for inbox & digest banner)
        $ulPrivStmt = $pdo->prepare("SELECT COUNT(*) FROM private_expenses WHERE userId = ? AND needsLabel = 1");
        $ulPrivStmt->execute([$uid]);
        $unlabeledPersonal = (int)$ulPrivStmt->fetchColumn();
        $unlabeledShared = 0;
        if ($coupleId) {
            $ulShStmt = $pdo->prepare("SELECT COUNT(*) FROM couple_finance_transactions WHERE coupleId = ? AND needsLabel = 1");
            $ulShStmt->execute([$coupleId]);
            $unlabeledShared = (int)$ulShStmt->fetchColumn();
        }
        $unlabeledCount = $unlabeledPersonal + $unlabeledShared;

        // Effective current balance (reconciled if lastBalanceAmount is set)
        $balanceSource = 'cycle_net';
        if ($settings['lastBalanceAmount'] !== null && !empty($settings['lastBalanceDate'])) {
            $dStmt = $pdo->prepare("SELECT amount, type FROM private_expenses WHERE userId = ? AND date > ? AND date <= ?");
            $dStmt->execute([$uid, $settings['lastBalanceDate'], $todayIso]);
            $delta = 0.0;
            while ($dr = $dStmt->fetch(PDO::FETCH_ASSOC)) {
                $da = (float)$dr['amount'];
                $delta += (($dr['type'] ?? 'expense') === 'income') ? $da : -$da;
            }
            $effectiveBalance = round($settings['lastBalanceAmount'] + $delta, 2);
            $balanceSource = 'reconciled';
        } elseif ($settings['fixedMonthlyIncome'] > 0 && $settings['incomeMode'] === 'fixed') {
            $effectiveBalance = round(max($settings['fixedMonthlyIncome'], $pIncome) - $pExpense, 2);
            $balanceSource = 'fixed_income_plan';
        } else {
            $effectiveBalance = round($pIncome - $pExpense, 2);
        }

        $bills = getCurrentUnpaidBillsBreakdown($pdo, $user, $todayIso);
        $plannedSavingsLeft = max(0.0, $settings['plannedMonthlySavings']);
        $safeToSpendTotal = round($effectiveBalance - $bills['totalUnpaid'] - $plannedSavingsLeft - $settings['emergencyReserve'], 2);
        $safeToSpendDaily = round($safeToSpendTotal / max(1, $cycle['remainingDays']), 2);
        $safeToSpendWeekly = round($safeToSpendDaily * min(7, $cycle['remainingDays']), 2);

        $burnRateDaily = round($pExpense / max(1, $cycle['elapsedDays']), 2);
        $runwayDays = null;
        if ($burnRateDaily > 0) {
            $availableForRunway = max(0.0, $effectiveBalance - $bills['totalUnpaid']);
            $runwayDays = (int)floor($availableForRunway / $burnRateDaily);
        }
        $projectedEndBalance = round($effectiveBalance - $bills['totalUnpaid'] - ($burnRateDaily * $cycle['remainingDays']), 2);

        $goalPacing = $coupleId ? computeGoalPacingList($pdo, $coupleId, $todayIso) : [];

        echo json_encode([
            'status' => 'success',
            'today' => $todayIso,
            'cycle' => $cycle,
            'settings' => $settings,
            'summary' => [
                'periodIncome' => round($pIncome, 2),
                'periodExpense' => round($pExpense, 2),
                'periodNet' => round($pIncome - $pExpense, 2),
                'balanceAdjustExpense' => round($balanceAdjustExpense, 2),
                'effectiveBalance' => $effectiveBalance,
                'balanceSource' => $balanceSource,
                'unpaidBills' => $bills,
                'plannedSavingsReserved' => round($plannedSavingsLeft, 2),
                'emergencyReserve' => round($settings['emergencyReserve'], 2),
                'safeToSpendTotal' => $safeToSpendTotal,
                'safeToSpendDaily' => $safeToSpendDaily,
                'safeToSpendWeekly' => $safeToSpendWeekly,
                'burnRateDaily' => $burnRateDaily,
                'runwayDays' => $runwayDays,
                'projectedEndBalance' => $projectedEndBalance
            ],
            'inbox' => [
                'unlabeledPersonal' => $unlabeledPersonal,
                'unlabeledShared' => $unlabeledShared,
                'unlabeledTotal' => $unlabeledCount
            ],
            'goalPacing' => $goalPacing,
            'digestPending' => ($unlabeledCount > 0 || $bills['dueSoonCount'] > 0)
        ]);
        break;

    case 'reconcileBalance':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $currentBalance = validateFinanceAmount($input['currentBalance'] ?? null, true, false);
        if ($currentBalance === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'موجودی فعلی معتبر الزامی است.']);
            exit();
        }
        $asOfDate = trim((string)($input['date'] ?? tgTehranTodayIso()));
        if (!isValidIsoDate($asOfDate)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فرمت تاریخ نامعتبر است (YYYY-MM-DD).']);
            exit();
        }
        $recordAdjustment = !empty($input['recordAdjustment']);
        $note = cleanFinanceText($input['note'] ?? 'تطبیق موجودی (خرج ثبت‌نشده)', 255) ?: 'تطبیق موجودی';

        $settings = getOrInitFinanceSettings($pdo, $uid);
        $isBaseline = ($settings['lastBalanceAmount'] === null || empty($settings['lastBalanceDate']));
        if (!$isBaseline && $asOfDate < $settings['lastBalanceDate']) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'تاریخ تطبیق نباید قبل از آخرین تاریخ موجودی ثبت‌شده باشد.']);
            exit();
        }
        $expectedBalance = $currentBalance;
        $difference = 0.0;
        $adjustedTxId = null;

        $pdo->beginTransaction();
        try {
            if (!$isBaseline) {
                $dStmt = $pdo->prepare("SELECT amount, type FROM private_expenses WHERE userId = ? AND date > ? AND date <= ?");
                $dStmt->execute([$uid, $settings['lastBalanceDate'], $asOfDate]);
                $delta = 0.0;
                while ($dr = $dStmt->fetch(PDO::FETCH_ASSOC)) {
                    $da = (float)$dr['amount'];
                    $delta += (($dr['type'] ?? 'expense') === 'income') ? $da : -$da;
                }
                $expectedBalance = round($settings['lastBalanceAmount'] + $delta, 2);
                $difference = round($expectedBalance - $currentBalance, 2);

                if ($recordAdjustment && abs($difference) >= 1.0) {
                    $adjType = ($difference > 0) ? 'expense' : 'income';
                    $adjAmt = round(abs($difference), 2);
                    $adjCat = ($adjType === 'expense') ? 'متفرقه' : 'درآمد متفرقه';
                    $adjDesc = ($adjType === 'expense') ? $note : ($note . ' (واریز ثبت‌نشده)');
                    $adjustedTxId = generateId('exp_');
                    $ins = $pdo->prepare("INSERT INTO private_expenses (id, userId, amount, category, description, date, type, dedupeHash, needsLabel, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, 'balance_adjust', NOW())");
                    $ins->execute([$adjustedTxId, $uid, $adjAmt, $adjCat, $adjDesc, $asOfDate, $adjType]);
                }
            }

            $up = $pdo->prepare("INSERT INTO finance_settings (userId, lastBalanceAmount, lastBalanceDate, updatedAt) VALUES (?, ?, ?, NOW())
                ON DUPLICATE KEY UPDATE lastBalanceAmount = VALUES(lastBalanceAmount), lastBalanceDate = VALUES(lastBalanceDate), updatedAt = NOW()");
            $up->execute([$uid, $currentBalance, $asOfDate]);

            $pdo->commit();
        } catch (Exception $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'خطا در تطبیق موجودی.']);
            exit();
        }

        echo json_encode([
            'status' => 'success',
            'isBaseline' => $isBaseline,
            'previousBalance' => $settings['lastBalanceAmount'],
            'previousBalanceDate' => $settings['lastBalanceDate'],
            'expectedBalance' => $expectedBalance,
            'currentBalance' => $currentBalance,
            'untrackedDifference' => $difference,
            'untrackedKind' => ($difference > 0) ? 'expense' : (($difference < 0) ? 'income' : 'none'),
            'adjustmentTransactionId' => $adjustedTxId,
            'date' => $asOfDate
        ]);
        break;

    case 'batchAddTransactions':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $items = $input['items'] ?? [];
        if (!is_array($items) || count($items) === 0) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'لیست تراکنش‌ها خالی است.']);
            exit();
        }
        if (count($items) > 50) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'حداکثر ۵۰ تراکنش در هر درخواست مجاز است.']);
            exit();
        }

        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : $uid;
        $members = getVerifiedCoupleMembers($pdo, $user);

        // Preload user's merchant rules keyed by hash for O(1) lookup
        $rStmt = $pdo->prepare("SELECT * FROM merchant_rules WHERE userId = ?");
        $rStmt->execute([$uid]);
        $rulesByHash = [];
        while ($rr = $rStmt->fetch(PDO::FETCH_ASSOC)) {
            $rulesByHash[$rr['matchKeyHash']] = $rr;
        }

        $created = [];
        $skippedDuplicates = 0;
        $invalidItems = [];

        $pdo->beginTransaction();
        try {
            foreach ($items as $idx => $item) {
                if (!is_array($item)) {
                    $invalidItems[] = $idx;
                    continue;
                }
                $amt = validateFinanceAmount($item['amount'] ?? null, false, false);
                $dateStr = trim((string)($item['date'] ?? tgTehranTodayIso()));
                if ($amt === null || !isValidIsoDate($dateStr)) {
                    $invalidItems[] = $idx;
                    continue;
                }

                // Resolve merchant rule if matchKey or matchKeyHash supplied
                $matchHash = '';
                if (!empty($item['matchKeyHash']) && preg_match('/^[a-f0-9]{64}$/i', trim($item['matchKeyHash']))) {
                    $matchHash = strtolower(trim($item['matchKeyHash']));
                } elseif (!empty($item['matchKey'])) {
                    $matchHash = computeMerchantKeyHash($uid, (string)$item['matchKey']);
                }
                $rule = ($matchHash !== '' && isset($rulesByHash[$matchHash])) ? $rulesByHash[$matchHash] : null;

                $scope = ($item['scope'] ?? ($rule ? $rule['defaultScope'] : 'personal')) === 'shared' ? 'shared' : 'personal';
                $category = cleanFinanceText($item['category'] ?? ($rule ? $rule['category'] : ''), 64) ?: 'متفرقه';
                $desc = cleanFinanceText($item['description'] ?? ($rule ? $rule['label'] : ''), 1000);
                $txType = in_array($item['type'] ?? '', ['expense', 'income'], true) ? $item['type'] : 'expense';
                $source = normalizeFinanceSource($item['source'] ?? 'sms_paste');
                $needsLabel = array_key_exists('needsLabel', $item)
                    ? (!empty($item['needsLabel']) ? 1 : 0)
                    : (($rule === null && $desc === '') ? 1 : 0);
                $dedupeHash = normalizeDedupeHash($item['dedupeHash'] ?? null);

                if ($scope === 'shared') {
                    if ($dedupeHash !== null) {
                        $dup = $pdo->prepare("SELECT id FROM couple_finance_transactions WHERE coupleId = ? AND dedupeHash = ? LIMIT 1");
                        $dup->execute([$coupleId, $dedupeHash]);
                        if ($dup->fetch()) {
                            $skippedDuplicates++;
                            continue;
                        }
                    }
                    $paidByUid = trim((string)($item['paidByUid'] ?? $uid));
                    if (!array_key_exists($paidByUid, $members)) {
                        $paidByUid = $uid;
                    }
                    $paidByName = $members[$paidByUid];
                    $splitMode = in_array($item['splitMode'] ?? ($rule ? $rule['defaultSplitMode'] : 'equal'), ['equal', 'custom', 'gift', 'shared_pot'], true)
                        ? ($item['splitMode'] ?? ($rule ? $rule['defaultSplitMode'] : 'equal'))
                        : 'equal';
                    $payerSharePercent = max(0, min(100, (int)($item['payerSharePercent'] ?? 50)));
                    $id = generateId('stx_');
                    $ins = $pdo->prepare("INSERT INTO couple_finance_transactions (id, coupleId, createdByUid, createdByName, paidByUid, paidByName, amount, category, description, date, type, splitMode, payerSharePercent, isSettled, dedupeHash, needsLabel, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW())");
                    $ins->execute([$id, $coupleId, $uid, $user['displayName'], $paidByUid, $paidByName, $amt, $category, $desc, $dateStr, $txType, $splitMode, $payerSharePercent, $dedupeHash, $needsLabel, $source]);
                    $created[] = ['id' => $id, 'scope' => 'shared', 'amount' => $amt, 'category' => $category, 'description' => $desc, 'date' => $dateStr, 'type' => $txType, 'needsLabel' => (bool)$needsLabel];
                } else {
                    if ($dedupeHash !== null) {
                        $dup = $pdo->prepare("SELECT id FROM private_expenses WHERE userId = ? AND dedupeHash = ? LIMIT 1");
                        $dup->execute([$uid, $dedupeHash]);
                        if ($dup->fetch()) {
                            $skippedDuplicates++;
                            continue;
                        }
                    }
                    $id = generateId('exp_');
                    $ins = $pdo->prepare("INSERT INTO private_expenses (id, userId, amount, category, description, date, type, dedupeHash, needsLabel, source, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())");
                    $ins->execute([$id, $uid, $amt, $category, $desc, $dateStr, $txType, $dedupeHash, $needsLabel, $source]);
                    $created[] = ['id' => $id, 'scope' => 'personal', 'amount' => $amt, 'category' => $category, 'description' => $desc, 'date' => $dateStr, 'type' => $txType, 'needsLabel' => (bool)$needsLabel];
                }

                if ($rule !== null) {
                    $pdo->prepare("UPDATE merchant_rules SET hitCount = hitCount + 1 WHERE id = ? AND userId = ?")->execute([$rule['id'], $uid]);
                }
            }
            $pdo->commit();
        } catch (Exception $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'خطا در ثبت دسته‌ای تراکنش‌ها.']);
            exit();
        }

        echo json_encode([
            'status' => 'success',
            'createdCount' => count($created),
            'skippedDuplicates' => $skippedDuplicates,
            'invalidIndexes' => $invalidItems,
            'created' => $created
        ]);
        break;

    case 'getUnlabeledTransactions':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : null;

        $pStmt = $pdo->prepare("SELECT id, amount, category, description, date, type, source, createdAt FROM private_expenses WHERE userId = ? AND needsLabel = 1 ORDER BY date DESC, createdAt DESC LIMIT 100");
        $pStmt->execute([$uid]);
        $personal = $pStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($personal as &$p) {
            $p['amount'] = (float)$p['amount'];
            $p['scope'] = 'personal';
        }
        unset($p);

        $shared = [];
        if ($coupleId) {
            $sStmt = $pdo->prepare("SELECT id, amount, category, description, date, type, splitMode, paidByName, source, createdAt FROM couple_finance_transactions WHERE coupleId = ? AND needsLabel = 1 ORDER BY date DESC, createdAt DESC LIMIT 100");
            $sStmt->execute([$coupleId]);
            $shared = $sStmt->fetchAll(PDO::FETCH_ASSOC);
            foreach ($shared as &$s) {
                $s['amount'] = (float)$s['amount'];
                $s['scope'] = 'shared';
            }
            unset($s);
        }

        echo json_encode([
            'status' => 'success',
            'personal' => $personal,
            'shared' => $shared,
            'totalCount' => count($personal) + count($shared)
        ]);
        break;

    case 'labelTransaction':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : $uid;
        $txId = cleanFinanceText($input['id'] ?? '', 64);
        $scope = ($input['scope'] ?? 'personal') === 'shared' ? 'shared' : 'personal';
        $category = cleanFinanceText($input['category'] ?? '', 64);
        $label = cleanFinanceText($input['description'] ?? $input['label'] ?? '', 255);

        if ($txId === '' || $category === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه تراکنش و دسته‌بندی الزامی است.']);
            exit();
        }

        if ($scope === 'shared') {
            $upd = $pdo->prepare("UPDATE couple_finance_transactions SET category = ?, description = ?, needsLabel = 0 WHERE id = ? AND coupleId = ?");
            $upd->execute([$category, $label, $txId, $coupleId]);
        } else {
            $upd = $pdo->prepare("UPDATE private_expenses SET category = ?, description = ?, needsLabel = 0 WHERE id = ? AND userId = ?");
            $upd->execute([$category, $label, $txId, $uid]);
        }
        if ($upd->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'تراکنش یافت نشد یا دسترسی ندارید.']);
            exit();
        }

        $savedRule = null;
        if (!empty($input['rememberRule']) && !empty($input['matchKey'])) {
            $matchKeyHash = computeMerchantKeyHash($uid, (string)$input['matchKey']);
            if ($matchKeyHash !== '') {
                $matchDisplay = cleanFinanceText($input['matchDisplay'] ?? $label, 64) ?: 'قانون ذخیره‌شده';
                // Ensure no raw 16-digit card number is stored in matchDisplay
                $matchDisplay = preg_replace('/\b\d{12,19}\b/', '****', $matchDisplay);
                $ruleId = generateId('mrul_');
                $defaultSplit = in_array($input['defaultSplitMode'] ?? 'equal', ['equal', 'custom', 'gift', 'shared_pot'], true) ? $input['defaultSplitMode'] : 'equal';
                $rUp = $pdo->prepare("INSERT INTO merchant_rules (id, userId, coupleId, matchKeyHash, matchDisplay, label, category, defaultScope, defaultSplitMode, hitCount, createdAt, updatedAt)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
                    ON DUPLICATE KEY UPDATE
                        label = VALUES(label),
                        category = VALUES(category),
                        defaultScope = VALUES(defaultScope),
                        defaultSplitMode = VALUES(defaultSplitMode),
                        hitCount = hitCount + 1,
                        updatedAt = NOW()");
                $rUp->execute([$ruleId, $uid, $coupleId, $matchKeyHash, $matchDisplay, $label ?: $category, $category, $scope, $defaultSplit]);
                $savedRule = [
                    'matchKeyHash' => $matchKeyHash,
                    'matchDisplay' => $matchDisplay,
                    'label' => $label ?: $category,
                    'category' => $category,
                    'defaultScope' => $scope
                ];
            }
        }

        echo json_encode(['status' => 'success', 'savedRule' => $savedRule]);
        break;

    case 'getMerchantRules':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $stmt = $pdo->prepare("SELECT id, matchKeyHash, matchDisplay, label, category, defaultScope, defaultSplitMode, hitCount, updatedAt FROM merchant_rules WHERE userId = ? ORDER BY hitCount DESC, updatedAt DESC LIMIT 200");
        $stmt->execute([$user['uid']]);
        $rules = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rules as &$rl) {
            $rl['hitCount'] = (int)$rl['hitCount'];
        }
        unset($rl);
        echo json_encode(['status' => 'success', 'rules' => $rules]);
        break;

    case 'saveMerchantRule':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : null;
        $ruleData = $input['rule'] ?? $input;
        $rawMatchKey = (string)($ruleData['matchKey'] ?? '');
        $matchKeyHash = '';
        if (!empty($ruleData['matchKeyHash']) && preg_match('/^[a-f0-9]{64}$/i', trim($ruleData['matchKeyHash']))) {
            $matchKeyHash = strtolower(trim($ruleData['matchKeyHash']));
        } else {
            $matchKeyHash = computeMerchantKeyHash($uid, $rawMatchKey);
        }
        $category = cleanFinanceText($ruleData['category'] ?? '', 64);
        $label = cleanFinanceText($ruleData['label'] ?? '', 128);
        if ($matchKeyHash === '' || $category === '' || $label === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'کلید تطبیق، برچسب و دسته‌بندی الزامی است.']);
            exit();
        }
        $matchDisplay = cleanFinanceText($ruleData['matchDisplay'] ?? $rawMatchKey, 64) ?: $label;
        $matchDisplay = preg_replace('/\b\d{12,19}\b/', '****', $matchDisplay);
        $defaultScope = ($ruleData['defaultScope'] ?? 'personal') === 'shared' ? 'shared' : 'personal';
        $defaultSplit = in_array($ruleData['defaultSplitMode'] ?? 'equal', ['equal', 'custom', 'gift', 'shared_pot'], true) ? $ruleData['defaultSplitMode'] : 'equal';
        $ruleId = generateId('mrul_');

        $stmt = $pdo->prepare("INSERT INTO merchant_rules (id, userId, coupleId, matchKeyHash, matchDisplay, label, category, defaultScope, defaultSplitMode, hitCount, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())
            ON DUPLICATE KEY UPDATE
                matchDisplay = VALUES(matchDisplay),
                label = VALUES(label),
                category = VALUES(category),
                defaultScope = VALUES(defaultScope),
                defaultSplitMode = VALUES(defaultSplitMode),
                updatedAt = NOW()");
        $stmt->execute([$ruleId, $uid, $coupleId, $matchKeyHash, $matchDisplay, $label, $category, $defaultScope, $defaultSplit]);

        $sel = $pdo->prepare("SELECT id, matchKeyHash, matchDisplay, label, category, defaultScope, defaultSplitMode, hitCount, updatedAt FROM merchant_rules WHERE userId = ? AND matchKeyHash = ? LIMIT 1");
        $sel->execute([$uid, $matchKeyHash]);
        $saved = $sel->fetch(PDO::FETCH_ASSOC);
        if ($saved) $saved['hitCount'] = (int)$saved['hitCount'];
        echo json_encode(['status' => 'success', 'rule' => $saved]);
        break;

    case 'deleteMerchantRule':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $ruleId = cleanFinanceText($input['id'] ?? $_GET['id'] ?? '', 64);
        if ($ruleId === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه قانون الزامی است.']);
            exit();
        }
        $del = $pdo->prepare("DELETE FROM merchant_rules WHERE id = ? AND userId = ?");
        $del->execute([$ruleId, $user['uid']]);
        if ($del->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'قانون یافت نشد.']);
            exit();
        }
        echo json_encode(['status' => 'success']);
        break;

    case 'getSmartBudgetSuggestions':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $todayIso = tgTehranTodayIso();
        $ninetyDaysAgo = (new DateTime($todayIso, new DateTimeZone('UTC')))->modify('-90 days')->format('Y-m-d');

        $bStmt = $pdo->prepare("SELECT budgets, monthlyIncomeGoal FROM private_budgets WHERE userId = ? LIMIT 1");
        $bStmt->execute([$uid]);
        $bRow = $bStmt->fetch(PDO::FETCH_ASSOC);
        $currentBudgets = ($bRow && !empty($bRow['budgets'])) ? (json_decode($bRow['budgets'], true) ?: []) : [];

        $eStmt = $pdo->prepare("SELECT category, SUM(amount) AS total90 FROM private_expenses WHERE userId = ? AND type = 'expense' AND date >= ? AND date <= ? GROUP BY category");
        $eStmt->execute([$uid, $ninetyDaysAgo, $todayIso]);
        $avgByCat = [];
        while ($er = $eStmt->fetch(PDO::FETCH_ASSOC)) {
            $avgByCat[$er['category']] = round((float)$er['total90'] / 3.0, -3);
        }

        $suggestions = [];
        $allCats = array_unique(array_merge(array_keys($currentBudgets), array_keys($avgByCat)));
        foreach ($allCats as $cat) {
            $limit = isset($currentBudgets[$cat]) ? (float)$currentBudgets[$cat] : 0.0;
            $avg = isset($avgByCat[$cat]) ? (float)$avgByCat[$cat] : 0.0;
            if ($avg <= 0 && $limit <= 0) continue;

            if ($limit > 0 && $avg > $limit * 1.15) {
                $suggestions[] = [
                    'category' => $cat,
                    'action' => 'increase',
                    'currentLimit' => $limit,
                    'avgMonthlySpent' => $avg,
                    'suggestedLimit' => round($avg * 1.05, -3)
                ];
            } elseif ($limit > 0 && $avg < $limit * 0.65) {
                $suggestions[] = [
                    'category' => $cat,
                    'action' => 'decrease',
                    'currentLimit' => $limit,
                    'avgMonthlySpent' => $avg,
                    'suggestedLimit' => max(0.0, round($avg * 1.15, -3))
                ];
            } elseif ($limit <= 0 && $avg > 0) {
                $suggestions[] = [
                    'category' => $cat,
                    'action' => 'set_limit',
                    'currentLimit' => 0.0,
                    'avgMonthlySpent' => $avg,
                    'suggestedLimit' => round($avg * 1.10, -3)
                ];
            }
        }

        echo json_encode([
            'status' => 'success',
            'windowDays' => 90,
            'suggestions' => $suggestions
        ]);
        break;

    case 'simulateWishlistPurchase':
        ensureFinanceCoupleSchema($pdo);
        $user = requireAuth($pdo);
        $uid = $user['uid'];
        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : null;

        $amount = validateFinanceAmount($input['amount'] ?? null, false, false);
        if ($amount === null) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'مبلغ معتبر برای شبیه‌سازی الزامی است.']);
            exit();
        }
        $wishlistItemId = !empty($input['wishlistItemId']) ? cleanFinanceText($input['wishlistItemId'], 64) : null;
        if ($wishlistItemId !== null) {
            if (!$coupleId) {
                http_response_code(403);
                echo json_encode(['status' => 'error', 'message' => 'دسترسی به ویش‌لیست نامعتبر است.']);
                exit();
            }
            $wlStmt = $pdo->prepare("SELECT id, title FROM wishlist WHERE id = ? AND coupleId = ? LIMIT 1");
            $wlStmt->execute([$wishlistItemId, $coupleId]);
            if (!$wlStmt->fetch()) {
                http_response_code(403);
                echo json_encode(['status' => 'error', 'message' => 'آیتم ویش‌لیست یافت نشد یا متعلق به این زوج نیست.']);
                exit();
            }
        }

        $scope = ($input['scope'] ?? 'personal') === 'shared' ? 'shared' : 'personal';
        $sharePct = max(0, min(100, (int)($input['payerSharePercent'] ?? ($scope === 'shared' ? 50 : 100))));
        $myCost = round($scope === 'shared' ? ($amount * ($sharePct / 100.0)) : $amount, 2);

        $todayIso = tgTehranTodayIso();
        $settings = getOrInitFinanceSettings($pdo, $uid);
        $cycle = computePaydayCycle($settings['paydayDay'], $settings['paydayCalendar'], $todayIso);

        // Reuse balance logic cleanly
        $pStmt = $pdo->prepare("SELECT amount, type FROM private_expenses WHERE userId = ? AND date >= ? AND date <= ?");
        $pStmt->execute([$uid, $cycle['cycleStart'], $cycle['cycleEnd']]);
        $pInc = 0.0;
        $pExp = 0.0;
        while ($row = $pStmt->fetch(PDO::FETCH_ASSOC)) {
            $a = (float)$row['amount'];
            if (($row['type'] ?? 'expense') === 'income') $pInc += $a;
            else $pExp += $a;
        }
        if ($settings['lastBalanceAmount'] !== null && !empty($settings['lastBalanceDate'])) {
            $dStmt = $pdo->prepare("SELECT amount, type FROM private_expenses WHERE userId = ? AND date > ? AND date <= ?");
            $dStmt->execute([$uid, $settings['lastBalanceDate'], $todayIso]);
            $delta = 0.0;
            while ($dr = $dStmt->fetch(PDO::FETCH_ASSOC)) {
                $da = (float)$dr['amount'];
                $delta += (($dr['type'] ?? 'expense') === 'income') ? $da : -$da;
            }
            $effectiveBalance = round($settings['lastBalanceAmount'] + $delta, 2);
        } elseif ($settings['fixedMonthlyIncome'] > 0 && $settings['incomeMode'] === 'fixed') {
            $effectiveBalance = round(max($settings['fixedMonthlyIncome'], $pInc) - $pExp, 2);
        } else {
            $effectiveBalance = round($pInc - $pExp, 2);
        }

        $bills = getCurrentUnpaidBillsBreakdown($pdo, $user, $todayIso);
        $beforeSafeTotal = round($effectiveBalance - $bills['totalUnpaid'] - $settings['plannedMonthlySavings'] - $settings['emergencyReserve'], 2);
        $afterSafeTotal = round($beforeSafeTotal - $myCost, 2);
        $beforeDaily = round($beforeSafeTotal / max(1, $cycle['remainingDays']), 2);
        $afterDaily = round($afterSafeTotal / max(1, $cycle['remainingDays']), 2);

        $goalsImpact = [];
        if ($coupleId) {
            $pacing = computeGoalPacingList($pdo, $coupleId, $todayIso);
            foreach ($pacing as $gp) {
                if ($gp['status'] === 'completed') continue;
                $monthlyPace = max(0.0, (float)$gp['recentPaceMonthly']);
                if ($monthlyPace <= 0 && $settings['plannedMonthlySavings'] > 0) {
                    $monthlyPace = $settings['plannedMonthlySavings'];
                }
                $delayWeeks = ($monthlyPace > 0) ? round(($myCost / $monthlyPace) * 4.33, 1) : null;
                $goalsImpact[] = [
                    'goalId' => $gp['id'],
                    'title' => $gp['title'],
                    'estimatedDelayWeeks' => $delayWeeks
                ];
            }
        }

        echo json_encode([
            'status' => 'success',
            'purchaseAmount' => $amount,
            'yourShareCost' => $myCost,
            'remainingDays' => $cycle['remainingDays'],
            'safeToSpendBefore' => $beforeSafeTotal,
            'safeToSpendAfter' => $afterSafeTotal,
            'safeToSpendDailyBefore' => $beforeDaily,
            'safeToSpendDailyAfter' => $afterDaily,
            'wouldGoNegative' => ($afterSafeTotal < 0),
            'goalsImpact' => $goalsImpact
        ]);
        break;

    // ----------------------------------------------------
    // PHASE 2: DAILY INTIMACY QUESTION & BLIND REVEAL
    // ----------------------------------------------------
    case 'getDailyQuestion':
        ensurePhase2Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        
        $date = trim($_GET['date'] ?? $input['date'] ?? '');
        if (!$date) {
            $tz = new DateTimeZone('Asia/Tehran');
            $now = new DateTime('now', $tz);
            $date = $now->format('Y-m-d');
        }

        $stmt = $pdo->prepare("SELECT * FROM daily_answers WHERE coupleId = ? AND questionDate = ? LIMIT 1");
        $stmt->execute([$coupleId, $date]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        $myAnswer = null;
        $myAnsweredAt = null;
        $partnerAnswer = null;
        $partnerAnsweredAt = null;
        $hasPartnerAnswered = false;
        $isRevealed = false;

        if ($row) {
            $isRevealed = (bool)$row['isRevealed'];
            if ($row['user1Uid'] === $myUid) {
                $myAnswer = $row['user1Answer'];
                $myAnsweredAt = $row['user1AnsweredAt'] ? (int)$row['user1AnsweredAt'] : null;
                $hasPartnerAnswered = !empty($row['user2Answer']);
                $partnerAnsweredAt = $row['user2AnsweredAt'] ? (int)$row['user2AnsweredAt'] : null;
                if ($isRevealed) {
                    $partnerAnswer = $row['user2Answer'];
                }
            } else if ($row['user2Uid'] === $myUid) {
                $myAnswer = $row['user2Answer'];
                $myAnsweredAt = $row['user2AnsweredAt'] ? (int)$row['user2AnsweredAt'] : null;
                $hasPartnerAnswered = !empty($row['user1Answer']);
                $partnerAnsweredAt = $row['user1AnsweredAt'] ? (int)$row['user1AnsweredAt'] : null;
                if ($isRevealed) {
                    $partnerAnswer = $row['user1Answer'];
                }
            } else {
                $hasPartnerAnswered = !empty($row['user1Answer']);
                $partnerAnsweredAt = $row['user1AnsweredAt'] ? (int)$row['user1AnsweredAt'] : null;
            }
        }

        echo json_encode([
            'status' => 'success',
            'date' => $date,
            'myAnswer' => $myAnswer,
            'myAnsweredAt' => $myAnsweredAt,
            'hasPartnerAnswered' => $hasPartnerAnswered,
            'partnerAnswer' => $partnerAnswer,
            'partnerAnsweredAt' => $partnerAnsweredAt,
            'isRevealed' => $isRevealed
        ]);
        break;

    case 'answerDailyQuestion':
        ensurePhase2Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $partnerUid = $user['partnerUid'] ?? '';
        $questionId = (int)($input['questionId'] ?? 1);
        $answer = trim($input['answer'] ?? '');
        $now = time();

        $date = trim($input['date'] ?? '');
        if (!$date) {
            $tz = new DateTimeZone('Asia/Tehran');
            $dt = new DateTime('now', $tz);
            $date = $dt->format('Y-m-d');
        }

        if (empty($answer)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'متن پاسخ نمی‌تواند خالی باشد.']);
            exit();
        }

        $stmt = $pdo->prepare("SELECT * FROM daily_answers WHERE coupleId = ? AND questionDate = ? LIMIT 1");
        $stmt->execute([$coupleId, $date]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        $isRevealed = false;
        $partnerAnswer = null;

        if (!$row) {
            // First partner answering
            $id = generateId('dans_');
            $ins = $pdo->prepare("INSERT INTO daily_answers (id, coupleId, questionId, questionDate, user1Uid, user1Answer, user1AnsweredAt, isRevealed, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NOW())");
            $ins->execute([$id, $coupleId, $questionId, $date, $myUid, $answer, $now]);

            if ($partnerUid) {
                $pokeId = generateId('poke_');
                $pStmt = $pdo->prepare("INSERT INTO pokes (id, coupleId, senderUid, senderName, recipientUid, message, itemId, itemTitle, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'daily_q', 'سوال روزانه صمیمیت', 0, NOW())");
                $pStmt->execute([
                    $pokeId,
                    $coupleId,
                    $myUid,
                    $user['displayName'],
                    $partnerUid,
                    "پارتنر شما به سوال صمیمیت امروز پاسخ داد! نوبت شماست که پاسخ بدید تا قفل جواب‌ها باز بشه 🎁✨"
                ]);
            }
        } else {
            if ($row['user1Uid'] === $myUid) {
                $upd = $pdo->prepare("UPDATE daily_answers SET user1Answer = ?, user1AnsweredAt = ? WHERE id = ?");
                $upd->execute([$answer, $now, $row['id']]);
                $isRevealed = (bool)$row['isRevealed'];
                if ($isRevealed) {
                    $partnerAnswer = $row['user2Answer'];
                }
            } else {
                $upd = $pdo->prepare("UPDATE daily_answers SET user2Uid = ?, user2Answer = ?, user2AnsweredAt = ?, isRevealed = 1 WHERE id = ?");
                $upd->execute([$myUid, $answer, $now, $row['id']]);
                $isRevealed = true;
                $partnerAnswer = $row['user1Answer'];

                if ($partnerUid) {
                    $pokeId = generateId('poke_');
                    $pStmt = $pdo->prepare("INSERT INTO pokes (id, coupleId, senderUid, senderName, recipientUid, message, itemId, itemTitle, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, 'daily_q_reveal', 'پاسخ‌های صمیمیت بازگشایی شد', 0, NOW())");
                    $pStmt->execute([
                        $pokeId,
                        $coupleId,
                        $myUid,
                        $user['displayName'],
                        $partnerUid,
                        "قفل پاسخ‌های سوال صمیمیت امروز بازگشایی شد! پاسخ پارتنرت رو بخون 🥰🎉"
                    ]);
                }
            }
        }

        echo json_encode([
            'status' => 'success',
            'myAnswer' => $answer,
            'myAnsweredAt' => $now,
            'partnerAnswer' => $partnerAnswer,
            'isRevealed' => $isRevealed
        ]);
        break;

    case 'getDailyQuestionsHistory':
        ensurePhase2Schema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];

        $stmt = $pdo->prepare("SELECT * FROM daily_answers WHERE coupleId = ? AND isRevealed = 1 ORDER BY questionDate DESC LIMIT 60");
        $stmt->execute([$coupleId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        echo json_encode(['status' => 'success', 'history' => $rows]);
        break;

    // ----------------------------------------------------
    // COUPLE CLOUD MESSENGER (HOST MYSQL + MEDIA UPLOADS)
    // ----------------------------------------------------
    case 'uploadChatAudio':
        $user = requireAuth($pdo);
        $uid = $user['uid'];

        $qStmt = $pdo->prepare("SELECT COUNT(*) as cnt, COALESCE(SUM(file_size), 0) as total_size FROM user_uploads WHERE uid = ? AND uploadedAt > DATE_SUB(NOW(), INTERVAL 1 HOUR)");
        $qStmt->execute([$uid]);
        $quota = $qStmt->fetch();
        if ((int)$quota['cnt'] >= 40 || (int)$quota['total_size'] >= (50 * 1024 * 1024)) {
            http_response_code(429);
            echo json_encode(['status' => 'error', 'message' => 'سقف آپلود ساعتی تکمیل شده است. لطفاً کمی بعد تلاش کنید.']);
            exit();
        }

        $uploadDir = __DIR__ . '/uploads/chat_audio';
        if (!is_dir($uploadDir)) {
            @mkdir($uploadDir, 0755, true);
        }
        $htFile = $uploadDir . '/.htaccess';
        if (!file_exists($htFile)) {
            @file_put_contents($htFile, "Options -Indexes -ExecCGI\n<FilesMatch \"\\.(php|php[0-9]|phtml|phar|pl|py|cgi|sh)$\">\n  Deny from all\n</FilesMatch>\n");
        }

        $audioRaw = null;
        if (isset($_FILES['audio']) && is_uploaded_file($_FILES['audio']['tmp_name'])) {
            $audioRaw = file_get_contents($_FILES['audio']['tmp_name']);
        } else {
            $b64 = $input['audio'] ?? $input['dataUrl'] ?? $_POST['audio'] ?? '';
            if (!$b64) {
                http_response_code(400);
                echo json_encode(['status' => 'error', 'message' => 'فایل صوتی دریافت نشد.']);
                exit();
            }
            if (strpos($b64, ',') !== false) {
                $b64 = substr($b64, strpos($b64, ',') + 1);
            }
            $audioRaw = base64_decode($b64, true);
        }

        if (!$audioRaw || strlen($audioRaw) < 32) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'داده پیام صوتی نامعتبر است.']);
            exit();
        }

        if (strlen($audioRaw) > (3 * 1024 * 1024)) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'حجم پیام صوتی نباید بیشتر از ۳ مگابایت باشد.']);
            exit();
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $realMime = strtolower((string)$finfo->buffer($audioRaw));
        $mimeExtMap = [
            'audio/webm' => 'webm',
            'video/webm' => 'webm',
            'audio/ogg' => 'ogg',
            'application/ogg' => 'ogg',
            'audio/mp4' => 'm4a',
            'video/mp4' => 'm4a',
            'audio/x-m4a' => 'm4a',
            'audio/mpeg' => 'mp3',
            'audio/wav' => 'wav',
            'audio/x-wav' => 'wav'
        ];

        if (!isset($mimeExtMap[$realMime])) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'فرمت پیام صوتی پشتیبانی نمی‌شود.']);
            exit();
        }

        $ext = $mimeExtMap[$realMime];
        $filename = 'voice_' . bin2hex(random_bytes(10)) . '_' . time() . '.' . $ext;
        $destPath = $uploadDir . '/' . $filename;

        if (@file_put_contents($destPath, $audioRaw) === false) {
            http_response_code(500);
            echo json_encode(['status' => 'error', 'message' => 'خطا در ذخیره پیام صوتی روی هاست.']);
            exit();
        }

        $fileSize = filesize($destPath);
        $uTrack = $pdo->prepare("INSERT INTO user_uploads (uid, filename, file_size, uploadedAt) VALUES (?, ?, ?, NOW())");
        $uTrack->execute([$uid, $filename, $fileSize]);

        $host = $_SERVER['HTTP_HOST'] ?? 'toghrool.ir';
        $fullUrl = 'https://' . $host . '/uploads/chat_audio/' . $filename;

        echo json_encode([
            'status' => 'success',
            'url' => $fullUrl,
            'relativeUrl' => '/uploads/chat_audio/' . $filename,
            'filename' => $filename
        ]);
        break;

    case 'getChatUnreadSummary':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $pdo->prepare("UPDATE users SET lastActiveAt = ?, isOnline = 1 WHERE uid = ?")->execute([$nowMs, $myUid]);

        $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM couple_chat_messages WHERE coupleId = ? AND room = 'couple' AND senderUid != ? AND readByPartner = 0 AND isDeleted = 0");
        $cntStmt->execute([$coupleId, $myUid]);
        $unreadCount = (int)$cntStmt->fetchColumn();

        $lastStmt = $pdo->prepare("SELECT id, senderUid, senderName, kind, text, createdAtMs FROM couple_chat_messages WHERE coupleId = ? AND room = 'couple' AND isDeleted = 0 ORDER BY createdAtMs DESC LIMIT 1");
        $lastStmt->execute([$coupleId]);
        $lastRow = $lastStmt->fetch(PDO::FETCH_ASSOC);
        $lastMessage = null;
        if ($lastRow) {
            $lastMessage = [
                'id' => (string)$lastRow['id'],
                'senderUid' => (string)$lastRow['senderUid'],
                'senderName' => (string)$lastRow['senderName'],
                'kind' => (string)$lastRow['kind'],
                'text' => (string)($lastRow['text'] ?? ''),
                'createdAtMs' => (int)$lastRow['createdAtMs']
            ];
        }

        $partnerTyping = false;
        $metaStmt = $pdo->prepare("SELECT user1Uid, user1TypingAt, user2Uid, user2TypingAt FROM couple_chat_meta WHERE roomKey = ? LIMIT 1");
        $metaStmt->execute([$coupleId . '::couple']);
        $metaRow = $metaStmt->fetch(PDO::FETCH_ASSOC);
        if ($metaRow) {
            if (!empty($metaRow['user1Uid']) && $metaRow['user1Uid'] !== $myUid && ($nowMs - (int)$metaRow['user1TypingAt']) < 6500) {
                $partnerTyping = true;
            }
            if (!empty($metaRow['user2Uid']) && $metaRow['user2Uid'] !== $myUid && ($nowMs - (int)$metaRow['user2TypingAt']) < 6500) {
                $partnerTyping = true;
            }
        }

        echo json_encode([
            'status' => 'success',
            'unreadCount' => $unreadCount,
            'partnerTyping' => $partnerTyping,
            'lastMessage' => $lastMessage
        ]);
        break;

    case 'getChatMessages':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $pdo->prepare("UPDATE users SET lastActiveAt = ?, isOnline = 1 WHERE uid = ?")->execute([$nowMs, $myUid]);

        $reqRoom = trim($input['room'] ?? $_GET['room'] ?? 'couple');
        list($_unused, $dbRoom, $clientRoom, $metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);
        $sinceUpdatedMs = (int)($input['sinceUpdatedMs'] ?? $_GET['sinceUpdatedMs'] ?? 0);
        $markRead = isset($input['markRead']) ? !empty($input['markRead']) : ($clientRoom === 'couple');

        if ($clientRoom === 'couple' && $markRead) {
            $pdo->prepare("UPDATE couple_chat_messages SET readByPartner = 1, updatedAtMs = ? WHERE coupleId = ? AND room = 'couple' AND senderUid != ? AND readByPartner = 0 AND isDeleted = 0")
                ->execute([$nowMs, $coupleId, $myUid]);
        }

        if ($sinceUpdatedMs > 0) {
            $msgStmt = $pdo->prepare("SELECT * FROM couple_chat_messages WHERE coupleId = ? AND room = ? AND updatedAtMs > ? ORDER BY createdAtMs ASC LIMIT 200");
            $msgStmt->execute([$coupleId, $dbRoom, $sinceUpdatedMs]);
            $rows = $msgStmt->fetchAll(PDO::FETCH_ASSOC);
        } else {
            $msgStmt = $pdo->prepare("SELECT * FROM (SELECT * FROM couple_chat_messages WHERE coupleId = ? AND room = ? AND isDeleted = 0 ORDER BY createdAtMs DESC LIMIT 150) sub ORDER BY createdAtMs ASC");
            $msgStmt->execute([$coupleId, $dbRoom]);
            $rows = $msgStmt->fetchAll(PDO::FETCH_ASSOC);
        }

        $messages = [];
        foreach ($rows as $r) {
            $messages[] = formatCoupleChatMessage($r, $myUid, $clientRoom);
        }

        $pinnedMessageId = null;
        $partnerTyping = false;
        $metaStmt = $pdo->prepare("SELECT pinnedMessageId, user1Uid, user1TypingAt, user2Uid, user2TypingAt FROM couple_chat_meta WHERE roomKey = ? LIMIT 1");
        $metaStmt->execute([$metaKey]);
        $metaRow = $metaStmt->fetch(PDO::FETCH_ASSOC);
        if ($metaRow) {
            $pinnedMessageId = !empty($metaRow['pinnedMessageId']) ? (string)$metaRow['pinnedMessageId'] : null;
            if ($clientRoom === 'couple') {
                if (!empty($metaRow['user1Uid']) && $metaRow['user1Uid'] !== $myUid && ($nowMs - (int)$metaRow['user1TypingAt']) < 6500) {
                    $partnerTyping = true;
                }
                if (!empty($metaRow['user2Uid']) && $metaRow['user2Uid'] !== $myUid && ($nowMs - (int)$metaRow['user2TypingAt']) < 6500) {
                    $partnerTyping = true;
                }
            }
        }

        $partnerOnline = false;
        $partnerLastActiveAt = null;
        $partnerBattery = null;
        if (!empty($user['partnerUid'])) {
            $pStmt = $pdo->prepare("SELECT isOnline, lastActiveAt, batteryLevel FROM users WHERE uid = ? LIMIT 1");
            $pStmt->execute([$user['partnerUid']]);
            $pRow = $pStmt->fetch(PDO::FETCH_ASSOC);
            if ($pRow) {
                $pLast = !empty($pRow['lastActiveAt']) ? (int)$pRow['lastActiveAt'] : null;
                $partnerLastActiveAt = $pLast;
                $partnerOnline = !empty($pRow['isOnline']) && $pLast !== null && (($nowMs - $pLast) < 90000);
                $partnerBattery = isset($pRow['batteryLevel']) ? (int)$pRow['batteryLevel'] : null;
            }
        }

        $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM couple_chat_messages WHERE coupleId = ? AND room = 'couple' AND senderUid != ? AND readByPartner = 0 AND isDeleted = 0");
        $cntStmt->execute([$coupleId, $myUid]);
        $unreadCount = (int)$cntStmt->fetchColumn();

        echo json_encode([
            'status' => 'success',
            'messages' => $messages,
            'pinnedMessageId' => $pinnedMessageId,
            'partnerTyping' => $partnerTyping,
            'partnerOnline' => $partnerOnline,
            'partnerLastActiveAt' => $partnerLastActiveAt,
            'partnerBattery' => $partnerBattery,
            'unreadCount' => $unreadCount,
            'serverTimeMs' => $nowMs
        ]);
        break;

    case 'sendChatMessage':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $msgInput = $input['message'] ?? $input;
        $reqRoom = trim($msgInput['room'] ?? 'couple');
        list($_unused, $dbRoom, $clientRoom, $metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);

        $kind = trim($msgInput['kind'] ?? 'text');
        if (!in_array($kind, ['text', 'image', 'voice', 'sticker'], true)) {
            $kind = 'text';
        }

        $text = mb_substr(trim((string)($msgInput['text'] ?? '')), 0, 4000);
        $mediaUrl = !empty($msgInput['mediaUrl']) ? mb_substr(trim((string)$msgInput['mediaUrl']), 0, 500) : null;
        $voiceDuration = isset($msgInput['voiceDuration']) && $msgInput['voiceDuration'] !== null ? max(1, min(600, (int)$msgInput['voiceDuration'])) : null;
        $stickerId = !empty($msgInput['stickerId']) ? mb_substr(trim((string)$msgInput['stickerId']), 0, 60) : null;
        $forwardedFrom = !empty($msgInput['forwardedFrom']) ? mb_substr(trim((string)$msgInput['forwardedFrom']), 0, 120) : null;

        if ($kind === 'text' && $text === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'متن پیام نمی‌تواند خالی باشد.']);
            exit();
        }
        if ($kind === 'image' && !$mediaUrl) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'آدرس تصویر الزامی است.']);
            exit();
        }
        if ($kind === 'sticker' && !$stickerId) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه استیکر الزامی است.']);
            exit();
        }

        $replyToJson = null;
        if (!empty($msgInput['replyTo']) && is_array($msgInput['replyTo']) && !empty($msgInput['replyTo']['id'])) {
            $replyToJson = json_encode([
                'id' => mb_substr(trim((string)$msgInput['replyTo']['id']), 0, 64),
                'senderName' => mb_substr(trim((string)($msgInput['replyTo']['senderName'] ?? '')), 0, 100),
                'text' => mb_substr(trim((string)($msgInput['replyTo']['text'] ?? '')), 0, 200)
            ], JSON_UNESCAPED_UNICODE);
        }

        $id = generateId('cmsg_');
        $readByPartner = ($clientRoom === 'saved') ? 1 : 0;

        $ins = $pdo->prepare("INSERT INTO couple_chat_messages (id, coupleId, room, senderUid, senderName, kind, text, mediaUrl, voiceDuration, stickerId, replyToJson, forwardedFrom, reactionsJson, isEdited, readByPartner, isDeleted, createdAtMs, updatedAtMs) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', 0, ?, 0, ?, ?)");
        $ins->execute([
            $id,
            $coupleId,
            $dbRoom,
            $myUid,
            $user['displayName'],
            $kind,
            $text,
            $mediaUrl,
            $voiceDuration,
            $stickerId,
            $replyToJson,
            $forwardedFrom,
            $readByPartner,
            $nowMs,
            $nowMs
        ]);

        // Clear sender typing heartbeat
        $pdo->prepare("UPDATE couple_chat_meta SET user1TypingAt = IF(user1Uid = ?, 0, user1TypingAt), user2TypingAt = IF(user2Uid = ?, 0, user2TypingAt) WHERE roomKey = ?")
            ->execute([$myUid, $myUid, $metaKey]);

        // Send Web Push Notification to partner when posting in couple chat
        if ($clientRoom === 'couple') {
            $recipientUid = $user['partnerUid'] ?? '';
            if (empty($recipientUid)) {
                $pStmt = $pdo->prepare("SELECT uid FROM users WHERE coupleId = ? AND uid != ? LIMIT 1");
                $pStmt->execute([$coupleId, $myUid]);
                $recipientUid = $pStmt->fetchColumn() ?: '';
            }
            if (!empty($recipientUid)) {
                $pushBody = $text;
                if ($kind === 'image') $pushBody = $text ? ('📷 ' . $text) : '📷 یک تصویر فرستاد';
                elseif ($kind === 'voice') $pushBody = '🎤 یک پیام صوتی فرستاد';
                elseif ($kind === 'sticker') $pushBody = '✨ یک استیکر طغرل فرستاد';

                sendPushToUser($pdo, $recipientUid, [
                    'title' => 'پیام جدید از ' . $user['displayName'] . ' 💬',
                    'body' => mb_substr($pushBody, 0, 120),
                    'tag' => 'toghrool_chat_' . $coupleId,
                    'url' => '/'
                ]);
            }
        }

        $createdRow = [
            'id' => $id,
            'coupleId' => $coupleId,
            'room' => $dbRoom,
            'senderUid' => $myUid,
            'senderName' => $user['displayName'],
            'kind' => $kind,
            'text' => $text,
            'mediaUrl' => $mediaUrl,
            'voiceDuration' => $voiceDuration,
            'stickerId' => $stickerId,
            'replyToJson' => $replyToJson,
            'forwardedFrom' => $forwardedFrom,
            'reactionsJson' => '{}',
            'isEdited' => 0,
            'readByPartner' => $readByPartner,
            'isDeleted' => 0,
            'createdAtMs' => $nowMs,
            'updatedAtMs' => $nowMs
        ];

        echo json_encode([
            'status' => 'success',
            'message' => formatCoupleChatMessage($createdRow, $myUid, $clientRoom)
        ]);
        break;

    case 'editChatMessage':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $id = trim($input['id'] ?? '');
        $reqRoom = trim($input['room'] ?? 'couple');
        $text = mb_substr(trim((string)($input['text'] ?? '')), 0, 4000);
        list($_unused, $dbRoom, $clientRoom, $_metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);

        if (!$id || $text === '') {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه و متن جدید پیام الزامی است.']);
            exit();
        }

        $upd = $pdo->prepare("UPDATE couple_chat_messages SET text = ?, isEdited = 1, updatedAtMs = ? WHERE id = ? AND coupleId = ? AND room = ? AND senderUid = ? AND kind = 'text' AND isDeleted = 0");
        $upd->execute([$text, $nowMs, $id, $coupleId, $dbRoom, $myUid]);
        if ($upd->rowCount() === 0) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'پیام یافت نشد یا امکان ویرایش آن وجود ندارد.']);
            exit();
        }

        $sel = $pdo->prepare("SELECT * FROM couple_chat_messages WHERE id = ? LIMIT 1");
        $sel->execute([$id]);
        $row = $sel->fetch(PDO::FETCH_ASSOC);

        echo json_encode([
            'status' => 'success',
            'message' => formatCoupleChatMessage($row, $myUid, $clientRoom)
        ]);
        break;

    case 'deleteChatMessage':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $id = trim($input['id'] ?? '');
        $reqRoom = trim($input['room'] ?? 'couple');
        list($_unused, $dbRoom, $clientRoom, $metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);

        if (!$id) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'شناسه پیام الزامی است.']);
            exit();
        }

        $sel = $pdo->prepare("SELECT * FROM couple_chat_messages WHERE id = ? AND coupleId = ? AND room = ? LIMIT 1");
        $sel->execute([$id, $coupleId, $dbRoom]);
        $existing = $sel->fetch(PDO::FETCH_ASSOC);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'پیام یافت نشد.']);
            exit();
        }

        if ($clientRoom !== 'saved' && $existing['senderUid'] !== $myUid) {
            http_response_code(403);
            echo json_encode(['status' => 'error', 'message' => 'فقط فرستنده پیام می‌تواند آن را حذف کند.']);
            exit();
        }

        $pdo->prepare("UPDATE couple_chat_messages SET isDeleted = 1, text = '', mediaUrl = NULL, updatedAtMs = ? WHERE id = ? AND coupleId = ? AND room = ?")
            ->execute([$nowMs, $id, $coupleId, $dbRoom]);

        $pdo->prepare("UPDATE couple_chat_meta SET pinnedMessageId = NULL WHERE roomKey = ? AND pinnedMessageId = ?")
            ->execute([$metaKey, $id]);

        echo json_encode(['status' => 'success', 'id' => $id]);
        break;

    case 'toggleChatReaction':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $id = trim($input['id'] ?? '');
        $emoji = trim((string)($input['emoji'] ?? ''));
        $reqRoom = trim($input['room'] ?? 'couple');
        list($_unused, $dbRoom, $clientRoom, $_metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);

        if (!$id || $emoji === '' || mb_strlen($emoji) > 12) {
            http_response_code(400);
            echo json_encode(['status' => 'error', 'message' => 'اطلاعات واکنش نامعتبر است.']);
            exit();
        }

        $sel = $pdo->prepare("SELECT * FROM couple_chat_messages WHERE id = ? AND coupleId = ? AND room = ? AND isDeleted = 0 LIMIT 1");
        $sel->execute([$id, $coupleId, $dbRoom]);
        $row = $sel->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            http_response_code(404);
            echo json_encode(['status' => 'error', 'message' => 'پیام یافت نشد.']);
            exit();
        }

        $map = !empty($row['reactionsJson']) ? json_decode($row['reactionsJson'], true) : [];
        if (!is_array($map)) $map = [];

        $currentUids = isset($map[$emoji]) && is_array($map[$emoji]) ? $map[$emoji] : [];
        if (in_array($myUid, $currentUids, true)) {
            $currentUids = array_values(array_diff($currentUids, [$myUid]));
        } else {
            $currentUids[] = $myUid;
        }

        if (count($currentUids) > 0) {
            $map[$emoji] = $currentUids;
        } else {
            unset($map[$emoji]);
        }

        $encodedReactions = json_encode($map, JSON_UNESCAPED_UNICODE);
        $pdo->prepare("UPDATE couple_chat_messages SET reactionsJson = ?, updatedAtMs = ? WHERE id = ?")
            ->execute([$encodedReactions, $nowMs, $id]);

        $row['reactionsJson'] = $encodedReactions;
        $row['updatedAtMs'] = $nowMs;

        echo json_encode([
            'status' => 'success',
            'message' => formatCoupleChatMessage($row, $myUid, $clientRoom)
        ]);
        break;

    case 'pinChatMessage':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];

        $reqRoom = trim($input['room'] ?? 'couple');
        $messageId = trim((string)($input['messageId'] ?? ''));
        list($_unused, $_dbRoom, $_clientRoom, $metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);
        $pinVal = $messageId !== '' ? $messageId : null;

        $stmt = $pdo->prepare("INSERT INTO couple_chat_meta (roomKey, coupleId, pinnedMessageId, updatedAt) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE pinnedMessageId = VALUES(pinnedMessageId), updatedAt = NOW()");
        $stmt->execute([$metaKey, $coupleId, $pinVal]);

        echo json_encode(['status' => 'success', 'pinnedMessageId' => $pinVal]);
        break;

    case 'setChatTyping':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $isTyping = !empty($input['isTyping']);
        $typingTs = $isTyping ? (int)round(microtime(true) * 1000) : 0;
        $metaKey = $coupleId . '::couple';

        $sel = $pdo->prepare("SELECT user1Uid, user2Uid FROM couple_chat_meta WHERE roomKey = ? LIMIT 1");
        $sel->execute([$metaKey]);
        $row = $sel->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            $pdo->prepare("INSERT INTO couple_chat_meta (roomKey, coupleId, user1Uid, user1TypingAt, updatedAt) VALUES (?, ?, ?, ?, NOW())")
                ->execute([$metaKey, $coupleId, $myUid, $typingTs]);
        } elseif ($row['user1Uid'] === $myUid || empty($row['user1Uid'])) {
            $pdo->prepare("UPDATE couple_chat_meta SET user1Uid = ?, user1TypingAt = ?, updatedAt = NOW() WHERE roomKey = ?")
                ->execute([$myUid, $typingTs, $metaKey]);
        } else {
            $pdo->prepare("UPDATE couple_chat_meta SET user2Uid = ?, user2TypingAt = ?, updatedAt = NOW() WHERE roomKey = ?")
                ->execute([$myUid, $typingTs, $metaKey]);
        }

        echo json_encode(['status' => 'success']);
        break;

    case 'clearChatHistory':
        ensureCoupleChatSchema($pdo);
        $user = requireCoupleMember($pdo);
        $coupleId = $user['coupleId'];
        $myUid = $user['uid'];
        $nowMs = (int)round(microtime(true) * 1000);

        $reqRoom = trim($input['room'] ?? 'couple');
        list($_unused, $dbRoom, $_clientRoom, $metaKey) = resolveCoupleChatRoom($coupleId, $myUid, $reqRoom);

        $pdo->prepare("UPDATE couple_chat_messages SET isDeleted = 1, text = '', mediaUrl = NULL, updatedAtMs = ? WHERE coupleId = ? AND room = ? AND isDeleted = 0")
            ->execute([$nowMs, $coupleId, $dbRoom]);
        $pdo->prepare("UPDATE couple_chat_meta SET pinnedMessageId = NULL WHERE roomKey = ?")
            ->execute([$metaKey]);

        echo json_encode(['status' => 'success']);
        break;

    // ----------------------------------------------------
    // WEB PUSH NOTIFICATIONS (RFC 8291 / RFC 8292)
    // ----------------------------------------------------
    case 'getVapidPublicKey':
        $user = requireAuth($pdo);
        echo json_encode([
            'status' => 'success',
            'publicKey' => TOGHROOL_VAPID_PUBLIC_KEY
        ]);
        break;

    case 'savePushSubscription':
        $user = requireAuth($pdo);
        $subscription = $input['subscription'] ?? [];
        $endpoint = trim($subscription['endpoint'] ?? '');
        $keys = $subscription['keys'] ?? [];
        $p256dh = trim($keys['p256dh'] ?? '');
        $auth = trim($keys['auth'] ?? '');

        if (!$endpoint || !$p256dh || !$auth) {
            http_response_code(400);
            echo json_encode([
                'status' => 'error',
                'message' => 'اطلاعات اشتراک پوش نامعتبر است.'
            ]);
            exit();
        }

        $coupleId = !empty($user['coupleId']) ? $user['coupleId'] : null;
        saveUserPushSubscription($pdo, $user['uid'], $coupleId, $endpoint, $p256dh, $auth);

        echo json_encode([
            'status' => 'success',
            'message' => 'اشتراک اعلان با موفقیت ثبت شد.'
        ]);
        break;

    case 'testPushNotification':
        $user = requireAuth($pdo);
        $res = sendPushToUser($pdo, $user['uid'], [
            'title' => 'تست اعلان طغرل 🔔',
            'body' => 'اعلان پس‌زمینه با موفقیت در این دستگاه فعال شد!',
            'isLovePing' => true,
            'tag' => 'toghrool_test_' . time(),
            'url' => '/'
        ]);
        echo json_encode([
            'status' => 'success',
            'results' => $res
        ]);
        break;

    // ----------------------------------------------------
    // DEFAULT HEALTH STATUS
    // ----------------------------------------------------
    default:
        echo json_encode([
            'status' => 'online',
            'app' => 'Toghrool Couple App API',
            'version' => '2.2-hardened-smart-finance',
            'security' => 'Bearer token authentication enabled',
            'php' => PHP_VERSION,
            'openssl' => extension_loaded('openssl'),
            'curl' => extension_loaded('curl'),
            'ec_derive' => function_exists('openssl_pkey_derive')
        ]);
        break;
}
