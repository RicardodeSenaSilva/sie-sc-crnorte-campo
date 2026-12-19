// Configuração do app de campo CT 071.
// API_URL: endereço do Apps Script publicado (App da Web). Vazio = modo demonstração (tudo fica no celular).
window.CFG = {
  API_URL: '',
  CONTRATO: 'CT 071/2026',
  RAIO_ALERTA_M: 150,     // foto a mais que isso do ponto entra com alerta
  LADO_MAX_PX: 1600,      // fotos reduzidas no celular antes de enviar
  QUALIDADE: 0.8,
  // Retrorrefletividade (mcd/m²/lx). Residual: TR 4.6 a. Inicial: definido em 19/12/2026. O servidor usa os mesmos valores.
  RETRO_MIN: { INICIAL: { Branca: 250, Amarela: 150 }, RESIDUAL: { Branca: 100, Amarela: 80 } },
  RETRO_LEITURAS: 10      // mínimo por marca longitudinal (NBR 14723:2020, 3.3.1)
};
