/// <reference types="vite/client" />

interface MercadoPagoBrickController {
  unmount: () => Promise<void> | void;
}

interface MercadoPagoBricksBuilder {
  create: (
    brick: string,
    containerId: string,
    settings: Record<string, unknown>
  ) => Promise<MercadoPagoBrickController>;
}

interface MercadoPagoInstance {
  bricks: () => MercadoPagoBricksBuilder;
}

interface Window {
  MercadoPago?: new (
    publicKey: string,
    options?: { locale?: string }
  ) => MercadoPagoInstance;
}
