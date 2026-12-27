const put = (id, text) => { document.getElementById(id).textContent = text ?? '' }
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
put('title', tab?.title)
const r = await chrome.runtime.sendMessage({ save: tab?.id, url: tab?.url }).catch(() => null)
put('state', r?.state ?? 'Not saved'); put('title', r?.title ?? tab?.title); put('more', r?.more ?? 'Something went wrong. Try again.')
