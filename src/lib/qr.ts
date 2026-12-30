import QRCode from 'qrcode';

export const EXISTING_INDEPENDENT_QR_URL = 'https://rusheru.github.io/My-qr-code/';

export function buildCertificateVerifyUrl(certificateNo: string, baseUrl?: string): string {
  const originBase =
    baseUrl?.replace(/\/$/, '') ||
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname.replace(/\/$/, '')}` : 'https://rusheru.github.io/Rusheru-Art-Website');
  const encoded = encodeURIComponent(certificateNo.trim().toUpperCase());
  return `${originBase}/?cert=${encoded}#verify`;
}

export async function renderQrToDataUrl(url: string, width = 560): Promise<string> {
  return QRCode.toDataURL(url, {
    width,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#141416',
      light: '#FAF8F4',
    },
  });
}

export async function downloadUrlQrPng(url: string, filename: string): Promise<void> {
  const dataUrl = await renderQrToDataUrl(url, 1200);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function downloadCertificateQrPng(certificateNo: string, baseUrl?: string): Promise<void> {
  const cleanCert = certificateNo.trim().toUpperCase();
  const verifyUrl = buildCertificateVerifyUrl(cleanCert, baseUrl);
  await downloadUrlQrPng(verifyUrl, `RUSHERU-COA-${cleanCert}.png`);
}
