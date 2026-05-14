let latestQr: string | null = null;
let whatsappConnected = false;

export function setLatestWhatsAppQr(qr: string | null): void {
  latestQr = qr;
}

export function getLatestWhatsAppQr(): string | null {
  return latestQr;
}

export function setWhatsAppConnected(connected: boolean): void {
  whatsappConnected = connected;
}

export function isWhatsAppConnected(): boolean {
  return whatsappConnected;
}