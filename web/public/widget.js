(() => {
  const script = document.currentScript
  const origin = new URL(script.src).origin
  const frame = document.createElement('iframe')
  frame.title = 'PawSpark rescuer widget'
  frame.src = origin + '/?embed=rescuer'
  frame.style.cssText = 'width:100%;height:1100px;border:0;display:block'
  frame.loading = 'lazy'
  script.after(frame)
  window.addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== origin || event.data?.type !== 'pawspark-height') return
    const h = Number(event.data.height)
    if (Number.isFinite(h)) frame.style.height = Math.min(5000, Math.max(300, h)) + 'px'
  })
})()
