<?php
// CLI-only consolidated daily finance digest & upcoming bill reminder job.
// Compatible with PHP 7.4+. Never expose to web requests.
// Recommended cPanel cron (every hour at minute 5):
//   5 * * * * /usr/local/bin/php /home/<cpanel_user>/public_html/toghrool/cron_finance_digest.php >/dev/null 2>&1

if (php_sapi_name() !== 'cli') {
    http_response_code(403);
    exit('Forbidden');
}

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/webpush.php';

// Ensure Tehran timezone (+03:30) for digest hour and Jalali/Gregorian due-day calculations
date_default_timezone_set('Asia/Tehran');

function cronGregorianToJalali($gy, $gm, $gd) {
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

function cronColumnExists($pdo, $table, $column) {
    $stmt = $pdo->prepare("SHOW COLUMNS FROM `{$table}` LIKE ?");
    $stmt->execute([$column]);
    return (bool)$stmt->fetch();
}

function cronJalaliToGregorian($jy, $jm, $jd) {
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

function cronDaysInJalaliMonth($jy, $jm) {
    if ($jm <= 6) return 31;
    if ($jm <= 11) return 30;
    list($gy, $gm, $gd) = cronJalaliToGregorian($jy, 12, 30);
    list($jy2, $jm2, $jd2) = cronGregorianToJalali($gy, $gm, $gd);
    return ($jy2 === $jy && $jm2 === 12 && $jd2 === 30) ? 30 : 29;
}

function cronCountUpcomingBills($pdo, $userId, $coupleId, $todayDay, $daysInMonth, $monthKeyGreg, $monthKeyJalali, $windowDays = 3) {
    $effectiveCouple = $coupleId ? $coupleId : $userId;
    $stmt = $pdo->prepare("SELECT dueDay, paidMonths FROM couple_recurring_bills WHERE isActive = 1 AND ((coupleId = ? AND scope = 'shared') OR (userId = ? AND scope = 'personal'))");
    $stmt->execute([$effectiveCouple, $userId]);

    $upcoming = 0;
    $dim = max(28, (int)$daysInMonth);
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        $paidMonths = !empty($row['paidMonths']) ? json_decode($row['paidMonths'], true) : [];
        if (!is_array($paidMonths)) $paidMonths = [];
        if (in_array($monthKeyGreg, $paidMonths, true) || in_array($monthKeyJalali, $paidMonths, true)) {
            continue;
        }
        $due = min($dim, max(1, (int)$row['dueDay']));
        $diff = ($due - $todayDay + $dim) % $dim;
        if ($diff >= 0 && $diff <= $windowDays) {
            $upcoming++;
        }
    }
    return $upcoming;
}

$nowHour = (int)date('G');
$todayIso = date('Y-m-d');
$todayDay = (int)date('j');
$monthKeyGreg = date('Y-m');
list($jy, $jm, $jd) = cronGregorianToJalali((int)date('Y'), (int)date('n'), (int)date('j'));
$monthKeyJalali = sprintf('%04d-%02d', $jy, $jm);

try {
    // Only proceed if finance_settings table exists
    $tblCheck = $pdo->query("SHOW TABLES LIKE 'finance_settings'");
    if (!$tblCheck || !$tblCheck->fetch()) {
        exit(0);
    }

    $hasPrivateNeedsLabel = cronColumnExists($pdo, 'private_expenses', 'needsLabel');
    $hasSharedNeedsLabel = cronColumnExists($pdo, 'couple_finance_transactions', 'needsLabel');

    // Fetch users whose digest is enabled, matches current hour, and hasn't been sent today
    $stmt = $pdo->prepare("
        SELECT fs.userId, fs.paydayCalendar, u.coupleId
        FROM finance_settings fs
        INNER JOIN users u ON u.uid = fs.userId
        WHERE fs.digestEnabled = 1
          AND fs.digestHour = ?
          AND (fs.lastDigestDate IS NULL OR fs.lastDigestDate <> ?)
    ");
    $stmt->execute([$nowHour, $todayIso]);
    $targets = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $sentCount = 0;
    foreach ($targets as $t) {
        $uid = $t['userId'];
        $coupleId = !empty($t['coupleId']) ? $t['coupleId'] : null;
        $useJalaliDay = (($t['paydayCalendar'] ?? 'jalali') === 'jalali');
        $refDay = $useJalaliDay ? $jd : $todayDay;
        $refDim = $useJalaliDay ? cronDaysInJalaliMonth($jy, $jm) : (int)date('t');

        $unlabeled = 0;
        if ($hasPrivateNeedsLabel) {
            $pStmt = $pdo->prepare("SELECT COUNT(*) FROM private_expenses WHERE userId = ? AND needsLabel = 1");
            $pStmt->execute([$uid]);
            $unlabeled += (int)$pStmt->fetchColumn();
        }
        if ($hasSharedNeedsLabel && $coupleId) {
            $sStmt = $pdo->prepare("SELECT COUNT(*) FROM couple_finance_transactions WHERE coupleId = ? AND needsLabel = 1");
            $sStmt->execute([$coupleId]);
            $unlabeled += (int)$sStmt->fetchColumn();
        }

        $upcomingBills = cronCountUpcomingBills($pdo, $uid, $coupleId, $refDay, $refDim, $monthKeyGreg, $monthKeyJalali, 3);

        // Only send a single consolidated push if there is actionable work
        if ($unlabeled <= 0 && $upcomingBills <= 0) {
            continue;
        }

        $parts = [];
        if ($unlabeled > 0) {
            $parts[] = $unlabeled . ' تراکنش نیاز به برچسب';
        }
        if ($upcomingBills > 0) {
            $parts[] = $upcomingBills . ' قسط/قبض نزدیک سررسید';
        }

        // Mark sent BEFORE sending to guarantee at-most-once delivery per day
        $upd = $pdo->prepare("UPDATE finance_settings SET lastDigestDate = ? WHERE userId = ?");
        $upd->execute([$todayIso, $uid]);

        $res = sendPushToUser($pdo, $uid, [
            'title' => 'جمع‌بندی مالی امشب طغرل',
            'body' => implode(' و ', $parts) . ' داری — با چند تپ ببندش.',
            'tag' => 'toghrool_finance_digest_' . $todayIso,
            'url' => '/?tab=finance'
        ]);
        if (!empty($res)) {
            $sentCount++;
        }
    }

    fwrite(STDOUT, "[cron_finance_digest] {$todayIso} H{$nowHour}: processed=" . count($targets) . " sent={$sentCount}\n");
} catch (Exception $e) {
    error_log('cron_finance_digest error: ' . $e->getMessage());
    exit(1);
}
