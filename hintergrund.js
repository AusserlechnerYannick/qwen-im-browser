// Ein Klick auf das Symbol öffnet die Seitenleiste. Geht sie zu, hört Qwen auf und lässt die Tabs los.
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});

chrome.runtime.onConnect.addListener(leiste => {
  let tabs = [];
  leiste.onMessage.addListener(m => { tabs = m; });         // in welchen Tabs Qwen gerade arbeitet
  leiste.onDisconnect.addListener(() => {
    for (const tabId of tabs) {
      chrome.debugger.detach({tabId}).catch(() => {});
      chrome.scripting.executeScript({target: {tabId}, func: () => globalThis.qwen?.weg()}).catch(() => {});
    }
  });
});
