/** Which build this is, and where it runs */
export const isAdminApp = __APP__ === 'admin', isWeb = __APP__ === 'web', isPc = navigator.userAgent.includes('SodaiAdmin');
