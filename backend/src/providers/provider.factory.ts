import { MetaWhatsAppProvider } from './meta.provider';
import { MockWhatsAppProvider } from './mock.provider';
import { WhatsAppProvider } from './whatsapp.interface';

let mockInstance: MockWhatsAppProvider | null = null;
let metaInstance: MetaWhatsAppProvider | null = null;

export function getWhatsAppProvider(): WhatsAppProvider {
  const providerType = (process.env.WHATSAPP_PROVIDER || 'mock').toLowerCase();

  if (providerType === 'meta') {
    if (!metaInstance) {
      metaInstance = new MetaWhatsAppProvider();
    }
    return metaInstance;
  }

  if (!mockInstance) {
    mockInstance = new MockWhatsAppProvider();
  }
  return mockInstance;
}
