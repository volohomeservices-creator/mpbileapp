import type { Alert, AlertButton } from 'react-native';

// Use the browser's modal layer so choices also work over an open RN sheet.
export const webAlert: typeof Alert.alert = (title, message, buttons, options) => {
  if (typeof document === 'undefined') return;
  const choices: AlertButton[] = buttons?.length ? buttons : [{ text: 'OK' }];
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'width:min(88vw,360px);box-sizing:border-box;margin:auto;border:0;border-radius:20px;padding:22px;color:#211936;background:white;font:16px/1.45 system-ui;box-shadow:0 12px 48px #160c3838;overflow-wrap:anywhere';
  const heading = document.createElement('strong');
  heading.textContent = title;
  dialog.setAttribute('aria-label', title || 'Notice');
  dialog.append(heading);
  if (message) {
    const body = document.createElement('p');
    body.style.whiteSpace = 'pre-wrap';
    body.textContent = message;
    dialog.append(body);
  }
  let settled = false;
  const finish = (choice?: AlertButton) => {
    if (settled) return;
    settled = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    if (choice) choice.onPress?.();
    else options?.onDismiss?.();
  };
  const cancel = choices.find(choice => choice.style === 'cancel');
  for (const choice of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = choice.text || 'OK';
    button.style.cssText = 'display:block;width:100%;min-height:44px;margin-top:10px;border:0;border-radius:12px;font:inherit;cursor:pointer;white-space:normal';
    button.style.background = choice === cancel ? '#f2eff8' : choice.style === 'destructive' ? '#b42332' : '#5416af';
    button.style.color = choice === cancel ? '#33264b' : 'white';
    button.onclick = () => finish(choice);
    dialog.append(button);
  }
  dialog.oncancel = event => {
    event.preventDefault();
    if (cancel || options?.cancelable !== false) finish(cancel);
  };
  document.body.append(dialog);
  dialog.showModal();
  const initial = cancel ? choices.indexOf(cancel) : choices.findIndex(choice => choice.style !== 'destructive');
  (dialog.querySelectorAll('button')[initial] || dialog).focus();
};
