export class ReCaptchaEnterpriseProvider{ constructor(k){ this.k=k; } }
export class ReCaptchaV3Provider{ constructor(k){ this.k=k; } }
export function initializeAppCheck(app, opts){ window.__appCheck = opts.provider.constructor.name+':'+opts.provider.k; return {}; }
