export function pixelStats(data:Uint8ClampedArray) {
  let n=0,x=0,y=0,r=0,g=0,b=0;
  for (let i=0;i<data.length;i+=4) {
    const w=data[i+3]/255;
    if (!w) continue;
    const v=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    n+=w; x+=w*v; y+=w*v*v;
    r+=w*data[i]; g+=w*data[i+1]; b+=w*data[i+2];
  }
  if (!n) return {};
  return {brightness:x/n/255*100,contrast:Math.sqrt(Math.max(0,y/n-(x/n)**2))/255*100,
    color:"#"+[r,g,b].map(c=>Math.round(c/n).toString(16).padStart(2,"0")).join("")};
}
