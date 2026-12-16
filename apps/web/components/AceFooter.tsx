import Link from "next/link";
import AceLogo from "./AceLogo";
import "./ace-footer.css";

const PHONE = "07511 849893";
const TEL = "tel:07511849893";

// Footer for the ACE Prestige Motors pages (dark, cyan accents). SKH Inc pages use SiteFooter.
export default function AceFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="af">
      <div className="wrap">
        <div className="af-cta">
          <div>
            <h2>Found the one?</h2>
            <p>Reserve any car online for £99, fully refundable, or call us and we’ll talk it through.</p>
          </div>
          <div className="af-cta-btns">
            <Link className="af-btn solid" href="/prestige/stock">View stock</Link>
            <a className="af-btn outline" href={TEL}>Call {PHONE}</a>
          </div>
        </div>

        <div className="af-grid">
          <div className="af-brand">
            <Link href="/prestige" aria-label="ACE Prestige Motors home">
              <AceLogo onDark className="af-logo" />
            </Link>
            <p>Hand-picked prestige cars, 120-point inspected and prepared in Lancashire.</p>
          </div>

          <nav aria-label="Cars">
            <h3>Cars</h3>
            <Link href="/prestige/stock">Find a car</Link>
            <Link href="/prestige/stock?sold=1">Recently sold</Link>
            <Link href="/prestige#finance">Finance</Link>
            <Link href="/prestige#partex">Part exchange</Link>
          </nav>

          <div>
            <h3>Opening hours</h3>
            <p className="af-hours">
              <span>Mon–Sat</span><strong>8:00–18:00</strong>
              <span>Sunday</span><strong>10:00–16:00</strong>
            </p>
            <p className="af-muted">Lancashire · Nationwide delivery</p>
          </div>

          <div>
            <h3>Get in touch</h3>
            <a className="af-phone" href={TEL}>{PHONE}</a>
            <a href="mailto:info@skhinc.co.uk">info@skhinc.co.uk</a>
            <Link href="/prestige#contact">Contact us</Link>
          </div>
        </div>

        <div className="af-legal">
          <span>© {year} ACE Prestige Motors. Part of <Link href="/">SKH Inc</Link>.</span>
          <span>Finance figures shown are illustrative only and not a financial promotion.</span>
        </div>
      </div>
    </footer>
  );
}
