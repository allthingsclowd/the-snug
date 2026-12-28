import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** A code for a camera to scan, drawn by a library from the link alone. */
export function Qr({ link }: { link: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then(setSvg, () => setSvg(''));
  }, [link]);
  return svg ? <div className="qr" role="img" aria-label="QR code for the link" dangerouslySetInnerHTML={{ __html: svg }} /> : null;
}
