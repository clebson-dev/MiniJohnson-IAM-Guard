export async function getBranding() {
  const response = await fetch('/api/branding', {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    // Sem marca configurada: usa os valores padrão do CSS/.env.
    return null;
  }
  return response.json();
}

export function applyBranding(branding) {
  if (!branding) return;

  const root = document.documentElement;
  if (branding.primaryColor) {
    root.style.setProperty('--brand-primary-color', branding.primaryColor);
  }
  if (branding.secondaryColor) {
    root.style.setProperty('--brand-secondary-color', branding.secondaryColor);
  }

  const brandNameEls = document.querySelectorAll('[data-brand-name]');
  if (branding.displayName && brandNameEls.length) {
    const [nome, sufixo] = branding.displayName.split(' ');
    brandNameEls.forEach((el) => {
      el.textContent = branding.displayName;
    });
  }

  const brandMarkEls = document.querySelectorAll('[data-brand-mark]');
  brandMarkEls.forEach((el) => {
    el.textContent = branding.displayName ? branding.displayName.charAt(0) : 'M';
  });

  const logoEls = document.querySelectorAll('[data-brand-logo]');
  if (branding.logoDataUrl) {
    logoEls.forEach((el) => {
      el.style.backgroundImage = `url("${branding.logoDataUrl}")`;
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
      el.textContent = '';
    });
  }

  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor && branding.primaryColor) {
    themeColor.setAttribute('content', branding.primaryColor);
  }
}

export function defaultBrandName() {
  return 'MJ IAM Guard';
}
