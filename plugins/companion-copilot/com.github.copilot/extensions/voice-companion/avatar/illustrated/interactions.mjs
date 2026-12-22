// Shared by the browser adapters. No calls to the host, diary, or rewards store.
import { visibleDates } from './unlock-dates.mjs';

export function touchKind(event, stage, art) {
  if (event.type === 'keydown') return event.key === 'Enter' && event.shiftKey ? 'highfive' : 'pet';
  for (let node = event.target; node && node !== stage; node = node.parentElement) {
    const label = node.getAttribute?.('data-part') || '';
    if (node === art?.headElement || node === art?.face?.head || node === art?.parts?.head || label === 'head') return 'pet';
    if (/^leg[LR]$|(?:^|-)(?:body|torso|shoulders|rump|hip|paw|palm|arm|arms|leg|foot|feet|wing|wingtip|flipper|tentacle|sucker|toes|tail)(?:-|$)/.test(label)) return 'highfive';
  }
  const rect = stage.getBoundingClientRect();
  return event.detail === 0 || !rect.height || event.clientY < rect.top + .48 * rect.height ? 'pet' : 'highfive';
}

export function bindTouch(stage, art, react) {
  const controller = new AbortController();
  const options = {signal: controller.signal};
  stage.tabIndex = 0;
  stage.setAttribute('aria-label', 'Pet your companion. Press Shift and Enter for a high-five.');
  stage.setAttribute('aria-keyshortcuts', 'Enter Space Shift+Enter');
  const handle = event => {
    if (event.type === 'keydown') {
      if (event.target !== stage || !['Enter',' '].includes(event.key)) return;
      event.preventDefault();
      if (event.repeat) return;
    } else {
      const control = event.target.closest?.('button,[role="button"],[data-mark],a,input,select,textarea,[data-keepsakes]');
      if (control && control !== stage) return;
    }
    react(touchKind(event, stage, art()), event);
  };
  stage.addEventListener('keydown', handle, options);
  stage.addEventListener('click', handle, options);
  return () => controller.abort();
}

const actions = {
  mug: ['Warm Mug','Take a sip','sip', 'takes a warm sip.'],
  dumbbell: ['Tiny Dumbbell','Lift a weight','lift','shows off a little strength!'],
  cone: ['Agility Cone','Practice footwork',null,'weaves around the cones!'],
};
export function createShelf(root, icon, thresholds, {stage, motion, name, notify, busy, reduced}) {
  root.dataset.keepsakes = '';
  let focused, current, running;
  const document = root.ownerDocument;
  const tip = document.createElement('span');
  tip.id = root.id + '-hint';
  tip.setAttribute('role','tooltip');
  tip.hidden = true;
  const hide = () => {
    if (current) current.button.removeAttribute('aria-describedby');
    current = null;
    tip.hidden = true;
  };
  const dismiss = () => { focused = null; hide(); };
  const show = item => {
    if (!item || item.button.hidden) return;
    hide();
    current = item;
    tip.textContent = item.label;
    item.button.setAttribute('aria-describedby', tip.id);
    tip.hidden = false;
  };
  const stop = () => {
    running?.cancel();
    running = null;
    for (const el of stage.querySelectorAll('[data-art-prop]')) el.remove();
  };
  const play = (id, reaction) => {
    dismiss();
    if (busy()) return notify(name() + ' is busy. Try again in a moment.');
    notify(name() + ' ' + actions[id][3]);
    stop();
    if (reduced()) return;
    const driver = motion();
    driver?.cancelAvatarTouchReaction?.();
    driver?.cancelKeepsakeReaction?.();
    if (reaction && driver?.playReaction?.(reaction, 'keepsake')) return;
    const svg = stage.querySelector(':scope > svg') || stage.querySelector('svg.cartoon-svg');
    if (!svg?.animate) return;
    const transforms = id === 'cone' ? ['none','translate(-9%, -3%) rotate(-4deg)','translate(9%, -4%) rotate(5deg)','translate(-5%, -2%)','none']
      : id === 'mug' ? ['none','translateY(3%) rotate(4deg)','translateY(3%) rotate(4deg)','none']
      : ['none','translateY(-4%)','none','translateY(-4%)','none'];
    for (const x of id === 'cone' ? [26,74] : [58]) {
      const prop = document.createElement('span');
      prop.dataset.artProp = id;
      prop.setAttribute('aria-hidden','true');
      prop.style.left = x + '%';
      prop.innerHTML = icon(id);
      stage.append(prop);
    }
    const anim = running = svg.animate(transforms.map(transform => ({transform})), {duration: 1550, easing: 'ease-in-out'});
    anim.onfinish = anim.oncancel = () => { if (running === anim) stop(); };
  };
  const entries = Object.entries(actions).map(([id,[label,hint,reaction]]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.dataset.keepsake = id;
    button.innerHTML = icon(id);
    button.setAttribute('aria-label', label + ' · ' + hint);
    const item = {id, button, label};
    let hovered = false;
    button.onfocus = () => show(focused = item);
    button.onblur = () => {
      if (focused === item) focused = null;
      if (!hovered && current === item) hide();
    };
    button.onpointerenter = () => { hovered = true; show(item); };
    button.onpointerleave = () => {
      hovered = false;
      if (current !== item) return;
      hide();
      show(focused);
    };
    button.onkeydown = event => {
      if (event.key === 'Escape' && current) { event.stopPropagation(); dismiss(); }
    };
    button.onclick = event => {
      event.stopPropagation();
      if (!button.hidden) play(id, reaction);
    };
    root.append(button);
    return item;
  });
  root.append(tip);
  return {
    stop,
    render(state) {
      if (busy() || reduced()) stop();
      const dates = visibleDates(state.keepsakeDates, state.bond, thresholds);
      for (const item of entries) {
        const {id, button} = item;
        button.hidden = !Array.isArray(state.keepsakes) || !state.keepsakes.includes(id);
        if (button.hidden && focused === item) focused = null;
        if (button.hidden && current === item) hide();
        const date = dates[id] ? new Date(dates[id] + 'T00:00:00Z').toLocaleDateString(undefined, {dateStyle:'medium',timeZone:'UTC'}) : 'Date not recorded';
        item.label = actions[id][0] + ' · ' + actions[id][1] + ' · Bond ' + thresholds[id] + ' · ' + date;
        if (current === item) tip.textContent = item.label;
      }
      root.hidden = entries.every(item => item.button.hidden);
    },
  };
}
