export function renderPhone(element, { alpha = 0, beta = 0, gamma = 0, source = '—' } = {}) {
  if (!element) return;
  element.style.setProperty('--phone-alpha', `${Number(alpha) || 0}deg`);
  element.style.setProperty('--phone-beta', `${Number(beta) || 0}deg`);
  element.style.setProperty('--phone-gamma', `${Number(gamma) || 0}deg`);
  element.dataset.source = source;
}
