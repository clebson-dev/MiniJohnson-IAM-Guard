import { qs } from '../core/dom.js';
import { api } from '../services/api.js';
import { refreshIcons } from '../core/icons.js';
import { toast } from '../components/toast.js';
import { escapeHtml } from '../utils/html.js';
import { applyBranding, defaultBrandName } from '../services/branding.js';

let currentState = null;
let loaded = false;
let loading = false;

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function mfaBadge(user) {
  if (user.totpEnabled) {
    return `<span class="badge badge-success">Ativo</span>
      <div class="field-hint">Desde ${escapeHtml(formatDateTime(user.totpEnrolledAt))}</div>`;
  }
  return `<span class="badge badge-warning">Pendente</span>
    <div class="field-hint">Configura no primeiro login</div>`;
}

function linkCell(user) {
  if (!user.enrollmentLinkExpiresAt) {
    return '<span class="text-ink-soft">Nenhum link ativo</span>';
  }
  return `<span class="badge badge-warning">Link ativo</span>
    <div class="field-hint">Até ${escapeHtml(formatDateTime(user.enrollmentLinkExpiresAt))}</div>`;
}

function userRow(user) {
  return `
    <tr>
      <td class="cell-strong">
        <div>${escapeHtml(user.name)}</div>
        <div class="field-hint">${escapeHtml(user.email)}</div>
      </td>
      <td>
        <span class="badge badge-brand">${escapeHtml(user.roleLabel || user.role)}</span>
        <div class="field-hint">${escapeHtml(user.title || '')}</div>
      </td>
      <td>${mfaBadge(user)}</td>
      <td>${linkCell(user)}</td>
      <td class="whitespace-nowrap">
        <button type="button" class="btn btn-secondary btn-xs" data-action="link"
          data-user-id="${escapeHtml(user.id)}" data-user-name="${escapeHtml(user.name)}">
          <i data-lucide="link" class="w-3 h-3"></i> Gerar link
        </button>
        <button type="button" class="btn btn-danger-outline btn-xs" data-action="reset"
          data-user-id="${escapeHtml(user.id)}" data-user-name="${escapeHtml(user.name)}">
          <i data-lucide="rotate-ccw" class="w-3 h-3"></i> Redefinir MFA
        </button>
      </td>
    </tr>
  `;
}

async function loadUsers(force = false) {
  if (loading) return;
  if (loaded && !force) return;
  if (currentState?.user?.role !== 'ADMIN') return;

  loading = true;
  const body = qs('#admin-users-body');
  if (body && !loaded) {
    body.innerHTML = '<tr><td colspan="5" class="text-center text-ink-soft">Carregando contas...</td></tr>';
  }

  try {
    const data = await api.get('/api/admin/users');
    loaded = true;
    if (body) {
      body.innerHTML = (data.users || []).map(userRow).join('') ||
        '<tr><td colspan="5" class="text-center text-ink-soft">Nenhuma conta encontrada.</td></tr>';
    }
    refreshIcons();
  } catch (error) {
    if (body) {
      body.innerHTML = `<tr><td colspan="5" class="text-center text-ink-soft">${escapeHtml(error.message)}</td></tr>`;
    }
    toast.show(error.message, 'error');
  } finally {
    loading = false;
  }
}

function showLinkResult(data) {
  const panel = qs('#admin-link-result');
  if (!panel) return;

  panel.classList.remove('hidden');
  const urlInput = qs('#admin-link-url');
  if (urlInput) urlInput.value = data.link;

  const email = qs('#admin-link-email');
  if (email) email.textContent = data.user?.email || '';

  const expiry = qs('#admin-link-expiry');
  if (expiry) expiry.textContent = formatDateTime(data.expiresAt);

  const mail = qs('#admin-link-mail');
  if (mail) {
    const subject = encodeURIComponent('Configuração do autenticador — MiniJohnson IAM Guard');
    const body = encodeURIComponent(
      `Olá, ${data.user?.name || ''}.\n\n` +
        `Use o link abaixo, válido até ${formatDateTime(data.expiresAt)} e de uso único, ` +
        'para configurar seu autenticador. O link pede sua senha atual e nunca deve ser compartilhado.\n\n' +
        `${data.link}\n\n` +
        'Se você não solicitou esta configuração, ignore a mensagem e avise o administrador.',
    );
    mail.href = `mailto:${encodeURIComponent(data.user?.email || '')}?subject=${subject}&body=${body}`;
  }

  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function generateLink(button) {
  const userId = button.getAttribute('data-user-id');
  if (!userId) return;
  button.disabled = true;
  try {
    const data = await api.post(`/api/admin/users/${userId}/enrollment-link`, {});
    showLinkResult(data);
    toast.show('Link one-time gerado com validade curta.', 'success');
    await loadUsers(true);
  } catch (error) {
    toast.show(error.message, 'error');
  } finally {
    button.disabled = false;
    refreshIcons();
  }
}

async function resetTotp(button) {
  const userId = button.getAttribute('data-user-id');
  const userName = button.getAttribute('data-user-name') || 'este usuário';
  if (!userId) return;
  const confirmed = window.confirm(
    `Redefinir o autenticador de ${userName}?\n\n` +
      'O TOTP atual e os códigos de recuperação serão apagados e todas as sessões serão encerradas. ' +
      'No próximo login o usuário configura um novo autenticador.',
  );
  if (!confirmed) return;

  button.disabled = true;
  try {
    await api.post(`/api/admin/users/${userId}/reset-totp`, {});
    toast.show('Autenticador redefinido e sessões revogadas.', 'success');
    await loadUsers(true);
  } catch (error) {
    toast.show(error.message, 'error');
  } finally {
    button.disabled = false;
    refreshIcons();
  }
}

export function createAdminPage() {
  return {
    render() {
      return `
        <section id="tab-admin" class="tab-panel hidden">
          <div class="panel">
            <div class="panel-header">
              <div>
                <h2 class="panel-title">Administração de identidades</h2>
                <p class="panel-subtitle">
                  Links one-time de configuração de autenticador. O segredo TOTP nunca é exibido ao administrador
                  e o link expira em 15 minutos, com uso único e confirmação de senha.
                </p>
              </div>
              <button type="button" id="admin-refresh-users" class="btn btn-secondary btn-sm">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Atualizar</span>
              </button>
            </div>

            <div class="panel-branding mt-6">
              <h3 class="panel-branding-title">Identidade visual da plataforma</h3>
              <p class="panel-branding-subtitle">
                Apenas o ADMIN pode alterar nome, logo e cores. A mudança é refletida em toda a aplicação
                e fica registrada na trilha de auditoria.
              </p>
              <form id="admin-branding-form" class="branding-form">
                <div class="form-grid">
                  <div class="field">
                    <label class="field-label">Nome exibido</label>
                    <input id="branding-display-name" class="input" type="text"
                      placeholder="MJ IAM Guard" />
                    <p class="field-hint">Nome da marca mostrado no cabeçalho e na tela de login.</p>
                  </div>
                  <div class="field">
                    <label class="field-label">Cor primária</label>
                    <input id="branding-primary-color" class="input" type="color" />
                    <p class="field-hint">Cor de botões, destaques e seleção.</p>
                  </div>
                  <div class="field">
                    <label class="field-label">Cor secundária</label>
                    <input id="branding-secondary-color" class="input" type="color" />
                    <p class="field-hint">Cor de textos secundários e badges.</p>
                  </div>
                  <div class="field">
                    <label class="field-label">Logo (imagem ou cole um data URL base64)</label>
                    <input id="branding-logo-data-url" class="input mono text-xs" type="text"
                      placeholder="https://exemplo.com/logo.png ou data:image/png;base64,..." />
                    <p class="field-hint">O logo é guardado no banco e sobrevive a rebuilds do container.</p>
                  </div>
                </div>
                <div class="form-actions">
                  <button type="button" id="admin-branding-reset" class="btn btn-ghost btn-sm">
                    <i data-lucide="rotate-ccw" class="w-3 h-3"></i>
                    <span>Redefinir para padrão</span>
                  </button>
                  <button type="submit" id="admin-branding-save" class="btn btn-primary btn-sm">
                    <i data-lucide="save" class="w-3 h-3"></i>
                    <span>Salvar marca</span>
                  </button>
                </div>
                <p id="admin-branding-msg" class="field-hint mt-3"></p>
              </form>
            </div>

            <div id="admin-link-result" class="alert alert-neutral hidden">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <strong>Link de configuração gerado</strong>
                  <p class="field-hint">
                    Envie apenas para <span id="admin-link-email" class="mono"></span>.
                    Expira em <span id="admin-link-expiry">—</span> e só pode ser usado uma vez.
                  </p>
                </div>
                <button type="button" id="admin-close-link" class="btn btn-ghost btn-xs">Fechar</button>
              </div>
              <div class="setup-secret-row">
                <input id="admin-link-url" class="input mono text-xs" type="text" readonly aria-label="Link de configuração" />
                <button type="button" id="admin-copy-link" class="btn btn-secondary btn-xs">Copiar link</button>
                <a id="admin-link-mail" class="btn btn-secondary btn-xs" href="#">
                  <i data-lucide="mail" class="w-3 h-3"></i> Abrir e-mail
                </a>
              </div>
              <p class="field-hint mt-2">
                Segurança: o link vai no fragmento da URL e não é registrado em logs do servidor.
                O usuário precisa da própria senha para ver o QR Code.
              </p>
            </div>

            <div class="table-shell mt-4">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>Papel</th>
                    <th>MFA</th>
                    <th>Link de configuração</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody id="admin-users-body">
                  <tr><td colspan="5" class="text-center text-ink-soft">Abra a aba para carregar as contas.</td></tr>
                </tbody>
              </table>
            </div>

            <p class="field-hint mt-3">
              Redefinir MFA apaga o segredo atual e os códigos de recuperação. Use quando o usuário perder
              o autenticador; a próxima entrada já conduz ao novo enrolment.
            </p>
          </div>
        </section>
      `;
    },

    async loadBranding() {
      try {
        const branding = await api.get('/api/branding');
        const display = qs('#branding-display-name');
        const primary = qs('#branding-primary-color');
        const secondary = qs('#branding-secondary-color');
        const logo = qs('#branding-logo-data-url');
        if (display && branding.displayName) display.value = branding.displayName;
        if (primary && branding.primaryColor) primary.value = branding.primaryColor;
        if (secondary && branding.secondaryColor) secondary.value = branding.secondaryColor;
        if (logo && branding.logoDataUrl) logo.value = branding.logoDataUrl;
        applyBranding(branding);
      } catch {
        // Sem marca customizada: mantém valores padrão do formulário.
      }
    },

    mount() {
      qs('#admin-refresh-users')?.addEventListener('click', () => loadUsers(true));

      qs('#admin-users-body')?.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-action]');
        if (!button) return;
        if (button.getAttribute('data-action') === 'link') {
          generateLink(button);
        } else if (button.getAttribute('data-action') === 'reset') {
          resetTotp(button);
        }
      });

      qs('#admin-copy-link')?.addEventListener('click', async (event) => {
        const input = qs('#admin-link-url');
        if (!input?.value) return;
        const button = event.currentTarget;
        try {
          await navigator.clipboard.writeText(input.value);
          button.textContent = 'Copiado!';
          setTimeout(() => {
            button.textContent = 'Copiar link';
          }, 2000);
        } catch {
          input.select();
          toast.show('Use Ctrl+C para copiar o link selecionado.', 'error');
        }
      });

      qs('#admin-close-link')?.addEventListener('click', () => {
        qs('#admin-link-result')?.classList.add('hidden');
      });

      const form = qs('#admin-branding-form');
      const msg = qs('#admin-branding-msg');
      const resetBtn = qs('#admin-branding-reset');
      const saveBtn = qs('#admin-branding-save');

      resetBtn?.addEventListener('click', async () => {
        const display = qs('#branding-display-name');
        const primary = qs('#branding-primary-color');
        const secondary = qs('#branding-secondary-color');
        const logo = qs('#branding-logo-data-url');
        if (display) display.value = defaultBrandName();
        if (primary) primary.value = '#D71600';
        if (secondary) secondary.value = '#5C5C5C';
        if (logo) logo.value = '';
        if (msg) { msg.textContent = ''; msg.classList.remove('alert-success', 'alert-danger'); }
      });

      form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!msg) return;
        msg.textContent = 'Salvando...';
        msg.classList.remove('alert-success', 'alert-danger');
        saveBtn?.setAttribute('disabled', 'disabled');
        try {
          const payload = {
            displayName: qs('#branding-display-name')?.value || undefined,
            logoDataUrl: qs('#branding-logo-data-url')?.value || undefined,
            primaryColor: qs('#branding-primary-color')?.value || undefined,
            secondaryColor: qs('#branding-secondary-color')?.value || undefined,
          };
          const data = await api.post('/api/branding', payload);
          applyBranding(data);
          msg.textContent = 'Marca atualizada com sucesso.';
          msg.classList.add('alert-success');
          toast.show('Identidade visual atualizada.', 'success');
        } catch (error) {
          msg.textContent = error.message || 'Não foi possível atualizar a marca.';
          msg.classList.add('alert-danger');
          toast.show(error.message || 'Erro ao atualizar a marca.', 'error');
        } finally {
          saveBtn?.removeAttribute('disabled');
        }
      });
    },

    update(state) {
      currentState = state;
      if (state?.user?.role === 'ADMIN') {
        loadUsers(false);
        loadBranding();
      }
    },
  };
}
