import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { overlay } from '../src/catalog.ts'

// A self-contained PMTiles v3 archive with one repeating tile of diagonal roads.
// Runs with no network. Optional external paths allow a second pass on actual GSI data.
function sampleArchive() {
  const lines = Array.from({length:15}, (_, i) => [[0, 224 * i], [4096, 224 * i + 800]])
  const tile = fromGeojsonVt({ RdCL: { features: [
    {type:2, geometry:lines, tags:{vt_rdctg:'国道'}},
  ] } }, {version:2})
  const encode = n => {
    const bytes=[]
    while(n>=128) { bytes.push((n%128) + 128); n=Math.floor(n/128) }
    return [...bytes,n]
  }
  const count = (4 ** 17 - 1) / 3
  const root = Buffer.from([1, 0, ...encode(count), ...encode(tile.length), 1])
  const data = Buffer.alloc(16384 + tile.length)
  data.write('PMTiles')
  data[7] = 3
  const fields = [127,root.length,127+root.length,2,16384,0,16384,tile.length,count,1,1]
  fields.forEach((n,i) => data.writeBigUInt64LE(BigInt(n), (i+1)*8))
  data.set([1,1,1,1,0,16],96)
  data.set(root,127)
  data.write('{}',127+root.length)
  data.set(tile,16384)
  return data
}

const sample = sampleArchive()
export async function serveVector(route, log) {
  const request=route.request()
  const url=request.url()
  const headers={'access-control-allow-origin':'*','access-control-expose-headers':'Content-Range,ETag'}
  if (log.vectorFail) return route.fulfill({status:log.vectorFail,headers,body:''})
  if(url===overlay.url) {
    const match=/^bytes=(\d+)-(\d+)$/.exec(request.headers().range ?? '')
    if(!match) return route.fulfill({status:416,headers,body:''})
    const path=process.env.KAMI_VECTOR
    const size=path ? statSync(path).size : sample.length
    const start=Number(match[1]),end=Math.min(size-1,Number(match[2]))
    const length=end-start+1
    if(length>2*1024*1024 || length<1) throw Error('Unexpected Range')
    const body=Buffer.alloc(length)
    if(path){
      const fd=openSync(path,'r')
      try{readSync(fd,body,0,length,start)}finally{closeSync(fd)}
    }else sample.copy(body,0,start,end+1)
    log.ranges.push([start,end])
    return route.fulfill({status:206,headers:{...headers,'content-range':'bytes '+start+'-'+end+'/'+size},body})
  }
  const glyph=/^https:\/\/gsi-cyberjapan.github.io\/optimal_bvmap\/glyphs\/(NotoSansJP-Regular)\/(\d+-\d+\.pbf)$/.exec(url)
  if(glyph && process.env.KAMI_GLYPHS) {
    return route.fulfill({headers,body:readFileSync(join(process.env.KAMI_GLYPHS,glyph[1],glyph[2]))})
  }
  throw Error('Unrecognized vector asset: '+url)
}
