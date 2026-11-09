// Helper to trigger PWA installation or open the installation guide modal
export async function triggerPwaInstall(): Promise<boolean> {
  const promptEvent = (window as any).__pwaInstallPrompt;

  if (promptEvent && typeof promptEvent.prompt === 'function') {
    try {
      await promptEvent.prompt();
      const choiceResult = await promptEvent.userChoice;
      if (choiceResult && choiceResult.outcome === 'accepted') {
        (window as any).__pwaInstallPrompt = null;
        window.dispatchEvent(new CustomEvent('pwa-installed'));
        return true;
      }
    } catch (err) {
      console.warn('[PWA] Prompt call error:', err);
    }
  }

  // If prompt is not directly callable (iOS Safari, Desktop without prompt, or already dismissed), open the guide modal
  window.dispatchEvent(new CustomEvent('open-pwa-install'));
  return false;
}
