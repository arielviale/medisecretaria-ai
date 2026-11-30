export interface PrescriptionProviderStatus {
  providerName: string;
  registeredInReNaPDiS: boolean;
  legalNotice: string;
}

export function getPrescriptionProviderStatus(provider = 'none'): PrescriptionProviderStatus {
  return {
    providerName: provider,
    registeredInReNaPDiS: false,
    legalNotice:
      'Comprobante médico interno. No sustituye receta electrónica certificada en ReNaPDiS (Ley 27.553 / Decreto 345/2024).'
  };
}
