// Generate a local, visual registration check without storing GSI photos.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { sceneInfo, periods } from '../src/catalog.ts'
import { metersPerPixel, tileURL } from '../src/model.ts'

const samples = [[58156,25848],[58157,25850],[58162,25849],[58161,25847],[58159,25851],[58160,25849]]
// XYZ imagery uses 256 pixels per tile. MapLibre uses a 512-pixel world at zoom 0.
const z=16
const N=2**z
const tx=lon=>N*(lon+180)/360
const ty=lat=>N*(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2
const [w,s,e,n]=sceneInfo.bounds
const originX=tx(w), originY=ty(n), spanX=tx(e)-originX, spanY=ty(s)-originY
const url='data:image/webp;base64,'+readFileSync('src/data/20261222.webp').toString('base64')

function visualize() {
  async function draw(canvas,source,bounds) {
    const img=new Image()
    img.crossOrigin='anonymous'
    img.src=source
    await img.decode()
    const ctx=canvas.getContext('2d')
    if(bounds){
      const [x,y,width,height]=bounds
      ctx.drawImage(img,x*img.width,y*img.height,width*img.width,height*img.height,0,0,256,256)
    } else ctx.drawImage(img,0,0)
    const data=ctx.getImageData(0,0,256,256).data
    const gray=new Float32Array(65536)
    for(let i=0;i<gray.length;i++)gray[i]=(data[4*i]+2*data[4*i+1]+data[4*i+2])/4
    return gray
  }

  // Normalized cross-correlation of luminance blocks. This only estimates apparent shifts.
  function match(a,b,mpp) {
    let best=-Infinity, dx=0,dy=0
    for(let y=-12;y<=12;y++)for(let x=-12;x<=12;x++){
      let l=0,r=0,ll=0,rr=0,lr=0,count=0
      for(let v=16;v<240;v+=2)for(let u=16;u<240;u+=2){
        const A=a[v*256+u], B=b[(v+y)*256+u+x]
        l+=A;r+=B;ll+=A*A;rr+=B*B;lr+=A*B;count++
      }
      const corr=(count*lr-l*r)/Math.sqrt((count*ll-l*l)*(count*rr-r*r))
      if(corr>best){best=corr;dx=x;dy=y}
    }
    return [dx,dy].join(',')+' px / '+(Math.hypot(dx,dy)*mpp).toFixed(1)+' m / r='+best.toFixed(2)
  }
  for(const section of document.querySelectorAll('section')){
    const out=section.querySelector('output')
    const [a,b,c]=section.querySelectorAll('canvas')
    const data=JSON.parse(section.dataset.data)
    Promise.all([draw(a,data.first),draw(b,data.second),draw(c,document.getElementById('local').src,data.crop)])
      .then(([left,mid,right])=>{
        out.textContent='2019 '+match(left,mid,data.mpp)+'　2026 '+match(left,right,data.mpp)
      }).catch(()=>{out.textContent='読込失敗'})
  }
}

const rows=samples.map(([x,y])=>{
  const data={first:tileURL(periods[4].url,z,x,y),second:tileURL(periods[5].url,z,x,y),
    crop:[(x-originX)/spanX,(y-originY)/spanY,1/spanX,1/spanY],mpp:metersPerPixel(35.49,z-1)}
  return `<section data-data='${JSON.stringify(data)}'><b>Z${z} / ${x} / ${y}</b>　<output>測定中</output><div>${'<canvas width="256" height="256"></canvas>'.repeat(3)}</div></section>`
})
mkdirSync('data/work',{recursive:true})
writeFileSync('data/work/alignment.html',`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="referrer" content="no-referrer">
<title>上瀬谷｜実画像の位置確認</title>
<style>body{font:14px system-ui;color:#153b43}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(620px,100%),1fr));gap:12px}canvas{width:33.3%}p{margin:4px 0}</style>
<p>各組の左から2007年度・2019年度・2026年12月22日。2007年度を基準に輝度の相関で推定した見かけの差（右・下が正）。</p>
<p>出典 <a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a>を直接表示し輝度で照合。 ${sceneInfo.credit}</p>
<img hidden id="local" src="${url}"><main>${rows.join('')}</main><script>(${visualize.toString()})()</script></html>`)
console.log('Open data/work/alignment.html to compare six areas with live GSI tiles.')
