export interface PrivacyBannerProps {
  readonly detail?: string | undefined;
}

/** Persistent REQ-PRIV-01 indicator. Rendered as a landmark so it is easy to find with a screen reader. */
export function PrivacyBanner({ detail = 'Files are parsed and scored on this device. Nothing leaves your browser.' }: PrivacyBannerProps) {
  return (
    <aside className="sf-privacy" aria-label="Privacy guarantee">
      <span className="sf-privacy__icon" aria-hidden="true">
        🔒
      </span>
      <strong>100% in your browser — zero data uploaded.</strong>
      <span className="sf-privacy__detail">{detail}</span>
    </aside>
  );
}
