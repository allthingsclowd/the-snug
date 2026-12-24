/** Whose game this is. To make it yours, change this file and the pictures in apps/web/brand. */
import mark from '../../brand/icon-small.svg';
import logo from '../../brand/geek-with-the-peak.png';

export const Mark = () => <img className="mark" src={mark} alt="" width="40" height="40" />;

/** At the foot of every page but the card table, where there's no room to spare. */
export function BrandFooter() {
  return (
    <footer className="brand">
      <a href="https://thegeekwiththepeak.com" target="_blank" rel="noreferrer">
        <img src={logo} alt="" width="38" height="56" />
        <span>Dealt by <strong>Geek with the Peak</strong></span>
      </a>
    </footer>
  );
}
