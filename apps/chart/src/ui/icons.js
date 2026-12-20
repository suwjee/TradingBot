const paths = {
  cursor:'M5 3l14 9-6 2-3 6L5 3z', trend:'M4 17L18 5M14 5h4v4', arrow:'M4 18L19 5m-6 0h6v6', ray:'M4 17L16 5M13 5h3v3', channel:'M4 16L15 5M9 20L20 9M4 12h4m8 0h4', path:'M4 18l5-9 5 6 6-10', hline:'M3 12h18', vline:'M12 3v18', brush:'M4 17c4-6 7 3 12-7 2-4 4-5 4-5', rect:'M4 5h16v14H4z', circle:'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', text:'M5 5h14M12 5v14', fib:'M4 5h16M4 9h16M4 14h16M4 19h16', measure:'M4 17L17 4l3 3L7 20zM10 11l3 3m0-6 3 3', zoom:'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm5 11 5 5M10 7v6m-3-3h6', magnet:'M7 4v8a5 5 0 0 0 10 0V4M7 8h4M13 8h4', eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', erase:'M5 16l8-10 6 5-6 8H8z', trash:'M5 7h14M9 7V4h6v3m-8 0 1 13h8l1-13', undo:'M9 7L4 12l5 5M5 12h8a6 6 0 0 1 6 6', redo:'M15 7l5 5-5 5m4-5h-8a6 6 0 0 0-6 6', search:'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm5 11 4 4', calendar:'M5 7h14v12H5zM8 3v4m8-4v4M5 10h14', camera:'M4 8h4l2-3h4l2 3h4v11H4zM12 11a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0-5v2m0 14v2M3 12h2m14 0h2M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2', chevron:'M8 10l4 4 4-4', layers:'M4 8l8-4 8 4-8 4-8-4zm0 5 8 4 8-4', fullscreen:'M5 9V5h4m6 0h4v4M5 15v4h4m6 0h4v-4', plus:'M12 5v14M5 12h14', info:'M12 11v6m0-10v.01', close:'M6 6l12 12M18 6 6 18', lock:'M7 10h10v10H7zM9 10V7a3 3 0 0 1 6 0v3', unlock:'M7 10h10v10H7zM9 10V7a3 3 0 0 1 5-2', copy:'M8 8h11v11H8zM5 16H4V5h11v1', more:'M5 12h.01M12 12h.01M19 12h.01'
};
paths.warning = 'M12 3 2.5 20h19L12 3zm0 6v5m0 3v.01';
paths.paste = 'M9 5H6v15h12V5h-3M9 3h6v4H9zM9 12h6m-6 4h6';
paths.news = 'M3 11v4l4 2h3l8 3V4l-8 5H7l-4 2zM10 9v8m-3 0 2 4h3l-2-4m11-7 2-1m-2 5 2 1m-3-9 1-2';
paths.external = 'M14 5h5v5m0-5-9 9M19 13v6H5V5h6';
paths.refresh = 'M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7';
paths.line = 'M4 19L20 5';
paths.chartSettings = paths.settings;
paths.dashboard = 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z';
paths.chart = 'M4 18V8m5 10V4m5 14v-7m5 7V6';
paths.bell = 'M6 17h12l-1.5-2.4V10a4.5 4.5 0 0 0-9 0v4.6L6 17zm4 3h4';
paths.cooking = 'M3 19a1.5 1.5 0 0 0 0 3h18a1.5 1.5 0 0 0 0-3H3zM4 19a8 8 0 0 1 16 0M12 11V9m-1 0h2M8 3c-1.8 1.8 1.8 2.2 0 4m4-5c-1.8 1.8 1.8 2.2 0 4m4-3c-1.8 1.8 1.8 2.2 0 4';
paths.telegram = 'M3 10.5 21 4l-3.5 16-6-4-3 3v-6l8.5-5-10 4.5L3 10.5z';
paths.sms = 'M4 5h16v12H9l-5 4V5zm4 6h.01m4 0h.01m4 0h.01';
paths.desktop = 'M3 4h18v13H3zM12 17v4m-4 0h8';
paths.mail = 'M3 5h18v14H3zM3 6l9 7 9-7';
paths.mobile = 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2 3h4m-3 12h2';
paths.phone = 'M8 3H5a2 2 0 0 0-2 2c0 8.8 7.2 16 16 16a2 2 0 0 0 2-2v-3l-5-2-2 2a12 12 0 0 1-6-6l2-2z';
paths.volume = 'M4 10v4h4l4 4V6l-4 4H4zm11-1a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10';
paths.alertSettings = 'M9.8 3.8h4.4l.6 2.4 1.4.8 2.4-.7 2.2 3.8-1.8 1.7v1.6l1.8 1.7-2.2 3.8-2.4-.7-1.4.8-.6 2.4H9.8l-.6-2.4-1.4-.8-2.4.7-2.2-3.8 1.8-1.7v-1.6L3.2 10l2.2-3.8 2.4.7 1.4-.8.6-2.3zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
paths.ringingBell = 'M10 19a2 2 0 0 0 4 0M5 17h14l-2-2v-5a5 5 0 0 0-10 0v5l-2 2zM12 3v2M5.2 5.3A9 9 0 0 0 3 10m15.8-4.7A9 9 0 0 1 21 10';
paths.history = 'M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5M12 8v4l3 2';
paths.profile = 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 8a7 7 0 0 1 14 0';
paths.pin = 'M8 4h8l-1 6 3 3v1H6v-1l3-3-1-6zm4 10v6';
paths.bookmark = 'M6 4h12v16l-6-4-6 4z';
paths.folder = 'M3 6h7l2 2h9v10H3zM3 6v12';
paths.target = 'M12 3v4m0 10v4M3 12h4m10 0h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z';
paths.database = 'M4 6c0-2 3.6-3 8-3s8 1 8 3-3.6 3-8 3-8-1-8-3zm0 0v6c0 2 3.6 3 8 3s8-1 8-3V6M4 12v6c0 2 3.6 3 8 3s8-1 8-3v-6';
paths.shield = 'M12 3l7 3v5c0 4.6-2.8 7.8-7 10-4.2-2.2-7-5.4-7-10V6l7-3zm-3 9 2 2 4-5';
paths.candles = 'M6 4v16m-2-5h4v-6H4v6zm8-12v18m-2-7h4V7h-4v6zm8-7v14m-2-3h4V9h-4v8z';
paths.activity = 'M3 12h4l2-6 4 12 2-6h6';
paths.login = 'M10 5H5v14h5m4-4 4-3-4-3m4 3H9';
paths.restart = 'M19 8a7 7 0 1 0 1 7M19 4v4h-4';
paths.play = 'M8 5l11 7-11 7V5z';
paths.stop = 'M6 6h12v12H6z';
paths.download = 'M12 4v11m-4-4 4 4 4-4M5 20h14';
paths.upload = 'M12 15V4m-4 4 4-4 4 4M5 20h14';
paths.exportCandles = 'M6 3h8l4 4v14H6zM14 3v5h4M9 17v-5m3 5V9m3 8v-3';
paths.sendReceive = 'M8 4v12m0-12-3 3m3-3 3 3M16 20V8m0 12-3-3m3 3 3-3';
paths.importExport = 'M7 3v8m0-8L4 6m3-3 3 3M17 21v-8m0 8-3-3m3 3 3-3M4 13h16';
paths.logout = 'M14 5h5v14h-5m-4-4 4-3-4-3m4 3H5';
paths.server = 'M5 5h14v5H5zm0 9h14v5H5zm3-6h.01M8 17h.01';
paths.language = 'M4 5h10M9 3c2 2.2 3 4.7 3 7s-1 4.8-3 7m-2 1 2 2 2-2M14 19h6m-3-2c-1.7-2.5-2.6-5.3-2.6-8S15.3 3.5 17 1m-3 18h6';
// Deliberately reads as a familiar WWW globe at toolbar sizes, matching the
// browser action rather than the generic language selector glyph.
paths.web = 'M3 12a9 9 0 1 0 18 0A9 9 0 0 0 3 12zm1.2 0h15.6M12 3c2.2 2.4 3.3 5.4 3.3 9S14.2 18.6 12 21M12 3C9.8 5.4 8.7 8.4 8.7 12s1.1 6.6 3.3 9M6 7.1h12M6 16.9h12M5.6 9.1l1.1 4 1.2-4 1.2 4 1.1-4M11.1 9.1l1.1 4 1.2-4 1.2 4 1.1-4';
paths.check = 'm5 12 4 4L19 6';
paths.edit = 'M4 16v4h4L20 8l-4-4L4 16zm10-10 4 4';
paths.infoCircle = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8v.01';
paths.cross = 'M6 6l12 12M18 6 6 18';
paths.terminal = 'M5 7l5 5-5 5m7 0h7';
paths.account_tree = 'M6 4h5v5H6zM13 15h5v5h-5zM6 15h5v5H6zM8.5 9v3.5H15V15m-6.5-2.5V15';
export function icon(name, size=20){return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.info}"/></svg>`}
