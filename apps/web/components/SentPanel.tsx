import "./sent-panel.css";

// "Sent" confirmation: a tick that draws itself in, a title, a line of detail and what happens next.
// Used after a car enquiry, a £99 reservation, a valuation request and an aftersale request.
export default function SentPanel({
  title,
  children,
  steps,
  reference,
  actions,
}: {
  title: string;
  children?: React.ReactNode;
  steps: string[];
  reference?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="sp" role="status" aria-live="polite">
      <svg className="sp-tick" viewBox="0 0 52 52" width="56" height="56" aria-hidden="true">
        <circle className="sp-ring" cx="26" cy="26" r="24" />
        <path className="sp-check" d="M15 27l7 7 15-16" />
      </svg>
      <h2 className="sp-title">{title}</h2>
      {children && <p className="sp-sub">{children}</p>}
      {reference && <div className="sp-ref">Reference <strong>{reference}</strong></div>}
      <div className="sp-next">
        <span className="sp-next-h">What happens next</span>
        <ol>
          {steps.map((s, i) => (
            <li key={i} style={{ animationDelay: `${0.55 + i * 0.12}s` }}>
              <b>{i + 1}</b>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </div>
      {actions && <div className="sp-actions">{actions}</div>}
    </div>
  );
}
