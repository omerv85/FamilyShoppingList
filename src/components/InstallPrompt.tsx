import { dismissPopup, promptInstall, useInstall } from "../install";
import { CloseIcon } from "../icons";

// Dismissible "Install the app" card above the add bar. Only shown in a browser tab (not once
// installed), and only where installing is possible. "Not now" hides it for 30 days.
export function InstallPrompt() {
  const { canPrompt, ios, dismissed } = useInstall();
  if (dismissed || (!canPrompt && !ios)) return null;

  return (
    <div className="install-popup" role="dialog" aria-labelledby="install-title">
      <img src="/icons/icon-192.png" alt="" width={44} height={44} className="install-icon" />
      <div className="install-text">
        <p id="install-title" className="install-title">
          Install the app
        </p>
        <p className="install-body">
          {canPrompt ? (
            "Add it to your home screen for quick access."
          ) : (
            <>
              Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
            </>
          )}
        </p>
      </div>
      {canPrompt && (
        <button type="button" className="btn btn-primary btn-small" onClick={() => void promptInstall()}>
          Install
        </button>
      )}
      <button type="button" className="icon-button install-close" onClick={dismissPopup} aria-label="Not now">
        <CloseIcon />
      </button>
    </div>
  );
}
