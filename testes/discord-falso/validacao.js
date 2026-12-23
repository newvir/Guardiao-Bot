// Validação dos corpos que o bot manda, com os limites publicados pelo Discord.
class ErroApi extends Error {
  constructor(status, code, message, errors) { super(message); Object.assign(this, { status, code, errors }); }
}
const falha = (status, code, message, errors) => { throw new ErroApi(status, code, message, errors); };

class Erros {
  constructor() { this.lista = []; }
  add(caminho, code, message) { this.lista.push({ caminho, code, message }); return this; }
  // Aninha como o Discord: { embeds: { 0: { title: { _errors: [...] } } } }
  lancar() {
    if (!this.lista.length) return;
    const raiz = {};
    for (const { caminho, code, message } of this.lista) {
      let no = raiz;
      for (const p of String(caminho).split('.')) no = no[p] ??= {};
      (no._errors ??= []).push({ code, message });
    }
    falha(400, 50035, 'Invalid Form Body', raiz);
  }
}
// O Discord conta pontos de código, não unidades UTF-16.
const tam = (s) => [...String(s)].length;
const texto = (e, cam, v, { min = 0, max, obrigatorio = false } = {}) => {
  if (v == null) { if (obrigatorio) e.add(cam, 'BASE_TYPE_REQUIRED', 'This field is required'); return; }
  if (typeof v !== 'string') { e.add(cam, 'STRING_TYPE_CONVERT', 'Could not interpret as string.'); return; }
  const n = tam(min ? v.trim() : v);
  if (min && !n) e.add(cam, 'BASE_TYPE_REQUIRED', 'This field is required');
  else if (n < min || n > max) e.add(cam, 'BASE_TYPE_BAD_LENGTH', `Must be between ${min} and ${max} in length.`);
};
const inteiro = (e, cam, v, min, max) => {
  if (v == null) return;
  if (!Number.isInteger(v)) e.add(cam, 'NUMBER_TYPE_COERCE', `Value "${v}" is not int.`);
  else if (v < min) e.add(cam, 'NUMBER_TYPE_MIN', `int value should be greater than or equal to ${min}.`);
  else if (v > max) e.add(cam, 'NUMBER_TYPE_MAX', `int value should be less than or equal to ${max}.`);
};
const url = (e, cam, v, esquemas = ['http:', 'https:', 'attachment:']) => {
  if (v == null) return;
  let u; try { u = new URL(v); } catch { u = null; }
  if (!u || !esquemas.includes(u.protocol)) e.add(cam, 'URL_TYPE_INVALID_URL', 'Not a well formed URL.');
  else if (v.length > 2048) e.add(cam, 'BASE_TYPE_MAX_LENGTH', 'Must be 2048 or fewer in length.');
};
const ID = /^\d{17,20}$/;
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\ufe0f?\u20e3|\p{Emoji_Component}|\u200d|\ufe0f)+$/u;
const emoji = (e, cam, v) => {
  if (v == null) return;
  if (v.id ? !ID.test(v.id) : !EMOJI.test(v.name ?? '') || /^[0-9#*]+$/.test(v.name)) e.add(`${cam}.id`, 'BUTTON_COMPONENT_INVALID_EMOJI', 'Invalid emoji');
};

function validarEmbeds(e, embeds) {
  if (embeds == null) return;
  if (embeds.length > 10) e.add('embeds', 'BASE_TYPE_MAX_LENGTH', 'Must be 10 or fewer in length.');
  let soma = 0;
  embeds.forEach((em, i) => {
    const c = `embeds.${i}`;
    texto(e, `${c}.title`, em.title, { max: 256 }); texto(e, `${c}.description`, em.description, { max: 4096 });
    texto(e, `${c}.footer.text`, em.footer?.text, { max: 2048, obrigatorio: Boolean(em.footer) }); texto(e, `${c}.author.name`, em.author?.name, { max: 256, obrigatorio: Boolean(em.author) });
    url(e, `${c}.url`, em.url, ['http:', 'https:', 'discord:']); url(e, `${c}.image.url`, em.image?.url); url(e, `${c}.thumbnail.url`, em.thumbnail?.url);
    inteiro(e, `${c}.color`, em.color, 0, 0xffffff);
    if (em.timestamp && Number.isNaN(Date.parse(em.timestamp))) e.add(`${c}.timestamp`, 'DATE_TIME_TYPE_PARSE', 'Could not parse');
    if ((em.fields?.length ?? 0) > 25) e.add(`${c}.fields`, 'BASE_TYPE_MAX_LENGTH', 'Must be 25 or fewer in length.');
    em.fields?.forEach((f, n) => { texto(e, `${c}.fields.${n}.name`, f.name, { min: 1, max: 256, obrigatorio: true }); texto(e, `${c}.fields.${n}.value`, f.value, { min: 1, max: 1024, obrigatorio: true }); });
    if (!em.title && !em.description && !em.fields?.length && !em.image && !em.thumbnail && !em.author && !em.footer && !em.timestamp && !em.url) e.add(`${c}.description`, 'BASE_TYPE_REQUIRED', 'This field is required');
    soma += tam(em.title ?? '') + tam(em.description ?? '') + tam(em.footer?.text ?? '') + tam(em.author?.name ?? '') + (em.fields ?? []).reduce((s, f) => s + tam(f.name ?? '') + tam(f.value ?? ''), 0);
  });
  if (soma > 6000) e.add('embeds', 'MAX_EMBED_SIZE_EXCEEDED', 'Embed size exceeds maximum size of 6000');
}

const SELECTS = [3, 5, 6, 7, 8];
function validarSelect(e, c, s) {
  texto(e, `${c}.placeholder`, s.placeholder, { max: 150 });
  inteiro(e, `${c}.min_values`, s.min_values, 0, 25); inteiro(e, `${c}.max_values`, s.max_values, 1, 25);
  const min = s.min_values ?? 1; const max = s.max_values ?? 1;
  if (min > max) e.add(`${c}.min_values`, 'BASE_TYPE_BAD_VALUE', 'min_values must be less than or equal to max_values');
  if (s.type === 3) {
    const n = s.options?.length ?? 0;
    if (n < 1 || n > 25) e.add(`${c}.options`, 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 25 in length.');
    else if (max > n) e.add(`${c}.options`, 'BASE_TYPE_MIN_LENGTH', `Must be ${max} or more in length.`);
    const vistos = new Set(); let padrao = 0;
    s.options?.forEach((o, i) => {
      texto(e, `${c}.options.${i}.label`, o.label, { min: 1, max: 100, obrigatorio: true }); texto(e, `${c}.options.${i}.value`, o.value, { min: 1, max: 100, obrigatorio: true });
      texto(e, `${c}.options.${i}.description`, o.description, { max: 100 }); emoji(e, `${c}.options.${i}.emoji`, o.emoji);
      if (vistos.has(o.value)) e.add(`${c}.options.${i}.value`, 'SELECT_COMPONENT_OPTION_VALUE_DUPLICATED', 'The specified option value is already used');
      vistos.add(o.value); padrao += o.default ? 1 : 0;
    });
    if (padrao > max) e.add(`${c}.options`, 'SELECT_COMPONENT_TOO_MANY_DEFAULTS', `Must have at most ${max} default options`);
  } else if (s.default_values) {
    const n = s.default_values.length;
    if (n && (n < min || n > max)) e.add(`${c}.default_values`, 'BASE_TYPE_BAD_LENGTH', `Must be between ${min} and ${max} in length.`);
    s.default_values.forEach((d, i) => { if (!ID.test(d.id)) e.add(`${c}.default_values.${i}.id`, 'NUMBER_TYPE_COERCE', 'Not snowflake.'); });
    if (new Set(s.default_values.map((d) => d.id)).size !== n) e.add(`${c}.default_values`, 'SET_TYPE_ALREADY_CONTAINS_VALUE', 'The set already contains this value');
  }
}
function validarInput(e, c, t, comLabel) {
  if (comLabel) texto(e, `${c}.label`, t.label, { min: 1, max: 45, obrigatorio: true });
  if (![1, 2].includes(t.style)) e.add(`${c}.style`, 'BASE_TYPE_CHOICES', 'Value must be one of {1, 2}.');
  inteiro(e, `${c}.min_length`, t.min_length, 0, 4000); inteiro(e, `${c}.max_length`, t.max_length, 1, 4000);
  texto(e, `${c}.placeholder`, t.placeholder, { max: 100 }); texto(e, `${c}.value`, t.value, { max: t.max_length ?? 4000 });
  if (t.value && t.min_length && tam(t.value) < t.min_length) e.add(`${c}.value`, 'BASE_TYPE_MIN_LENGTH', `Must be ${t.min_length} or more in length.`);
}

function validarComponentes(e, lista, { modal = false, v2 = false } = {}) {
  if (lista == null) return;
  const ids = new Set(); let total = 0;
  const cid = (c, x) => {
    texto(e, `${c}.custom_id`, x.custom_id, { min: 1, max: 100, obrigatorio: true });
    if (ids.has(x.custom_id)) e.add(`${c}.custom_id`, 'COMPONENT_CUSTOM_ID_DUPLICATED', 'Component custom id cannot be duplicated');
    ids.add(x.custom_id);
  };
  const botao = (c, b) => {
    if (![1, 2, 3, 4, 5, 6].includes(b.style)) e.add(`${c}.style`, 'BASE_TYPE_CHOICES', 'Value must be one of {1, 2, 3, 4, 5, 6}.');
    if (b.style === 5) { if (!b.url) e.add(`${c}.url`, 'BUTTON_COMPONENT_LINK_URL_REQUIRED', 'A url is required'); else if (b.url.length > 512) e.add(`${c}.url`, 'BASE_TYPE_MAX_LENGTH', 'Must be 512 or fewer in length.'); url(e, `${c}.url`, b.url, ['http:', 'https:', 'discord:']); if (b.custom_id) e.add(`${c}.custom_id`, 'BUTTON_COMPONENT_CUSTOM_ID_URL_EXCLUSIVE', 'A custom id and url cannot both be specified'); }
    else { cid(c, b); if (b.url) e.add(`${c}.url`, 'BUTTON_COMPONENT_CUSTOM_ID_URL_EXCLUSIVE', 'A custom id and url cannot both be specified'); }
    texto(e, `${c}.label`, b.label, { max: 80 }); emoji(e, `${c}.emoji`, b.emoji);
    if (!b.label && !b.emoji) e.add(`${c}.label`, 'BUTTON_COMPONENT_LABEL_OR_EMOJI_REQUIRED', 'A label or emoji is required');
  };
  const visitar = (c, x, topo) => {
    total++;
    if (x.type === 1) {
      const f = x.components ?? [];
      if (f.length < 1 || f.length > 5) return e.add(`${c}.components`, 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 5 in length.');
      if (f.some((y) => y.type !== 2) && f.length > 1) e.add(`${c}.components`, 'COMPONENT_LAYOUT_WIDTH_EXCEEDED', 'The specified component exceeds the maximum width');
      f.forEach((y, i) => {
        const cc = `${c}.components.${i}`; total++;
        if (modal) { if (y.type !== 4) return e.add(`${cc}.type`, 'BASE_TYPE_CHOICES', 'Value must be one of {4}.'); cid(cc, y); return validarInput(e, cc, y, true); }
        if (y.type === 2) return botao(cc, y);
        if (SELECTS.includes(y.type)) { cid(cc, y); return validarSelect(e, cc, y); }
        return e.add(`${cc}.type`, 'BASE_TYPE_CHOICES', 'Value must be one of {2, 3, 5, 6, 7, 8}.');
      });
      return undefined;
    }
    if (modal) {
      if (x.type === 10) return texto(e, `${c}.content`, x.content, { min: 1, max: 4000, obrigatorio: true });
      if (x.type !== 18) return e.add(`${c}.type`, 'BASE_TYPE_CHOICES', 'Value must be one of {1, 10, 18}.');
      texto(e, `${c}.label`, x.label, { min: 1, max: 45, obrigatorio: true }); texto(e, `${c}.description`, x.description, { max: 100 });
      const y = x.component; const cc = `${c}.component`; total++;
      if (!y) return e.add(cc, 'BASE_TYPE_REQUIRED', 'This field is required');
      cid(cc, y);
      if (y.type === 4) return validarInput(e, cc, y, false);
      if (SELECTS.includes(y.type)) return validarSelect(e, cc, y);
      if (![19, 21, 22, 23].includes(y.type)) e.add(`${cc}.type`, 'BASE_TYPE_CHOICES', 'Invalid component type.');
      return undefined;
    }
    if (!v2) return e.add(`${c}.type`, 'BASE_TYPE_CHOICES', 'Value must be one of {1}.');
    if (x.type === 10) return texto(e, `${c}.content`, x.content, { min: 1, max: 4000, obrigatorio: true });
    if (x.type === 9) {
      const f = x.components ?? [];
      if (f.length < 1 || f.length > 3) e.add(`${c}.components`, 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 3 in length.');
      f.forEach((y, i) => visitar(`${c}.components.${i}`, y));
      if (!x.accessory) e.add(`${c}.accessory`, 'BASE_TYPE_REQUIRED', 'This field is required');
      else { total++; if (x.accessory.type === 2) botao(`${c}.accessory`, x.accessory); else url(e, `${c}.accessory.media.url`, x.accessory.media?.url); }
      return undefined;
    }
    if (x.type === 17 && topo) return (x.components ?? []).forEach((y, i) => visitar(`${c}.components.${i}`, y, false));
    if (x.type === 12) { const n = x.items?.length ?? 0; if (n < 1 || n > 10) e.add(`${c}.items`, 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 10 in length.'); return undefined; }
    if ([13, 14].includes(x.type)) return undefined;
    return e.add(`${c}.type`, 'BASE_TYPE_CHOICES', 'Invalid component type.');
  };
  if (!v2 && lista.length > 5) e.add('components', 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 5 in length.');
  lista.forEach((x, i) => visitar(`components.${i}`, x, true));
  if (v2 && total > 40) e.add('components', 'BASE_TYPE_BAD_LENGTH', 'Total number of components cannot exceed 40');
}

const MENCOES = ['roles', 'users', 'everyone'];
// p: corpo; op.edicao: true em PATCH; op.arquivos: arquivos do multipart; op.atual: mensagem editada
function validarMensagem(p, { edicao = false, arquivos = [], atual } = {}) {
  const e = new Erros();
  const v2 = Boolean(((p.flags ?? 0) | (atual?.flags ?? 0)) & 32768);
  texto(e, 'content', p.content, { max: 2000 });
  validarEmbeds(e, p.embeds); validarComponentes(e, p.components, { v2 });
  if (v2 && (p.content || p.embeds?.length)) e.add(p.content ? 'content' : 'embeds', 'MESSAGE_CANNOT_USE_LEGACY_FIELDS_WITH_COMPONENTS_V2', 'The field cannot be used when using MessageFlags.IS_COMPONENTS_V2');
  if ((p.attachments?.length ?? arquivos.length) > 10) e.add('attachments', 'BASE_TYPE_MAX_LENGTH', 'Must be 10 or fewer in length.');
  if (p.sticker_ids?.length > 3) e.add('sticker_ids', 'BASE_TYPE_MAX_LENGTH', 'Must be 3 or fewer in length.');
  const am = p.allowed_mentions;
  if (am) {
    am.parse?.forEach((x, i) => { if (!MENCOES.includes(x)) e.add(`allowed_mentions.parse.${i}`, 'BASE_TYPE_CHOICES', `Value must be one of ${MENCOES}`); });
    for (const k of ['users', 'roles']) {
      if (am[k]?.length > 100) e.add(`allowed_mentions.${k}`, 'BASE_TYPE_MAX_LENGTH', 'Must be 100 or fewer in length.');
      if (am[k]?.length && am.parse?.includes(k)) e.add('allowed_mentions', 'MESSAGE_ALLOWED_MENTIONS_PARSE_EXCLUSIVE', `parse:["${k}"] and ${k}: [ids...] are mutually exclusive.`);
      am[k]?.forEach((x, i) => { if (!ID.test(x)) e.add(`allowed_mentions.${k}.${i}`, 'NUMBER_TYPE_COERCE', `Value "${x}" is not snowflake.`); });
    }
  }
  e.lancar();
  const cheio = (k) => (p[k] === undefined && edicao ? Boolean(atual?.[k]?.length) : Boolean(typeof p[k] === 'string' ? p[k].trim() : p[k]?.length));
  if (!cheio('content') && !cheio('embeds') && !cheio('components') && !cheio('attachments') && !arquivos.length && !p.sticker_ids?.length && !p.poll && !(p.message_reference?.type === 1)) falha(400, 50006, 'Cannot send an empty message');
}
function validarModal(m) {
  const e = new Erros();
  texto(e, 'custom_id', m?.custom_id, { min: 1, max: 100, obrigatorio: true }); texto(e, 'title', m?.title, { min: 1, max: 45, obrigatorio: true });
  if (!m?.components?.length || m.components.length > 5) e.add('components', 'BASE_TYPE_BAD_LENGTH', 'Must be between 1 and 5 in length.');
  validarComponentes(e, m?.components, { modal: true });
  e.lancar();
}
function validarEscolhas(l) {
  const e = new Erros();
  if (!Array.isArray(l)) e.add('choices', 'BASE_TYPE_REQUIRED', 'This field is required');
  else { if (l.length > 25) e.add('choices', 'BASE_TYPE_MAX_LENGTH', 'Must be 25 or fewer in length.'); l.forEach((c, i) => { texto(e, `choices.${i}.name`, c.name, { min: 1, max: 100, obrigatorio: true }); if (typeof c.value === 'string') texto(e, `choices.${i}.value`, c.value, { min: 1, max: 100, obrigatorio: true }); }); }
  e.lancar();
}

const NOME_CMD = /^[-_\u02BC\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u;
function validarComandos(lista) {
  const e = new Erros();
  const nomes = new Set(); const conta = { 1: 0, 2: 0, 3: 0 };
  const nome = (c, v) => { if (typeof v !== 'string' || !NOME_CMD.test(v) || v !== v.toLowerCase()) e.add(`${c}.name`, 'APPLICATION_COMMAND_INVALID_NAME', 'Command name is invalid'); };
  lista.forEach((cmd, i) => {
    const c = String(i); const tipo = cmd.type ?? 1; conta[tipo]++;
    const chave = `${tipo}:${cmd.name}`;
    if (nomes.has(chave)) e.add(c, 'APPLICATION_COMMANDS_DUPLICATE_NAME', 'Application command names must be unique');
    nomes.add(chave);
    if (tipo !== 1) { texto(e, `${c}.name`, cmd.name, { min: 1, max: 32, obrigatorio: true }); if (cmd.description) e.add(`${c}.description`, 'APPLICATION_COMMAND_CONTEXT_MENU_DESCRIPTION_CANNOT_BE_SET', 'Context menu commands cannot have description'); return; }
    let soma = 0;
    nome(c, cmd.name); texto(e, `${c}.description`, cmd.description, { min: 1, max: 100, obrigatorio: true }); soma += tam(cmd.name) + tam(cmd.description ?? '');
    const opcoes = (cam, l, nivel) => {
      if (!l) return;
      if (l.length > 25) e.add(cam, 'BASE_TYPE_MAX_LENGTH', 'Must be 25 or fewer in length.');
      const vistos = new Set(); let opcional = false; const temSub = l.some((o) => o.type <= 2);
      l.forEach((o, n) => {
        const k = `${cam}.${n}`;
        nome(k, o.name); texto(e, `${k}.description`, o.description, { min: 1, max: 100, obrigatorio: true }); soma += tam(o.name) + tam(o.description ?? '');
        if (vistos.has(o.name)) e.add(cam, 'APPLICATION_COMMAND_OPTIONS_NAME_ALREADY_EXISTS', 'Option name already exists'); vistos.add(o.name);
        if (temSub && o.type > 2) e.add(k, 'APPLICATION_COMMAND_OPTIONS_TYPE_INVALID', 'Sub-command and sub-command group option types are mutually exclusive to all other types');
        if (o.type === 2 && nivel > 0 || o.type === 1 && nivel > 1) e.add(k, 'APPLICATION_COMMAND_OPTIONS_TYPE_INVALID', 'Invalid nesting');
        if (o.type <= 2) return opcoes(`${k}.options`, o.options, o.type === 2 ? 1 : 2);
        if (!Number.isInteger(o.type) || o.type > 11) e.add(`${k}.type`, 'BASE_TYPE_CHOICES', 'Invalid option type.');
        if (o.required && opcional) e.add(k, 'APPLICATION_COMMAND_OPTIONS_REQUIRED_INVALID', 'Required options must be placed before non-required options'); if (!o.required) opcional = true;
        if (o.choices?.length > 25) e.add(`${k}.choices`, 'BASE_TYPE_MAX_LENGTH', 'Must be 25 or fewer in length.');
        if (o.choices?.length && o.autocomplete) e.add(k, 'APPLICATION_COMMAND_OPTION_AUTOCOMPLETE_CHOICES', 'autocomplete cannot be true with choices');
        if (o.min_value != null && o.max_value != null && o.min_value > o.max_value) e.add(`${k}.max_value`, 'BASE_TYPE_BAD_VALUE', 'max_value < min_value');
        inteiro(e, `${k}.min_length`, o.min_length, 0, 6000); inteiro(e, `${k}.max_length`, o.max_length, 1, 6000);
        o.choices?.forEach((x, y) => { texto(e, `${k}.choices.${y}.name`, x.name, { min: 1, max: 100, obrigatorio: true }); if (o.type === 3) texto(e, `${k}.choices.${y}.value`, x.value, { min: 1, max: 100, obrigatorio: true }); soma += tam(x.name) + (o.type === 3 ? tam(x.value) : 0); });
        return undefined;
      });
    };
    opcoes(`${c}.options`, cmd.options, 0);
    if (soma > 8000) e.add(c, 'APPLICATION_COMMAND_TOO_LARGE', 'Command exceeds maximum size (8000)');
  });
  e.lancar();
  if (conta[1] > 100 || conta[2] > 15 || conta[3] > 15) falha(400, 30032, 'Maximum number of application commands reached (100)');
}
module.exports = { ErroApi, falha, Erros, tam, texto, inteiro, ID, validarMensagem, validarModal, validarEscolhas, validarComandos };
