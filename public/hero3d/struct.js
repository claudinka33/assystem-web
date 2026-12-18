// Bare steel structure of the AS system building (same footprint as the finished model).
// Every part gets userData.kind: 'found' | 'col' | 'beam' | 'truss' | 'purlin' | 'brace'
// and userData.x for left-to-right staggering.
function buildStructure(S,T){
  const lin=c=>new T.Color(c).convertSRGBToLinear();
  const steel=new T.MeshStandardMaterial({color:lin('#7f8c97'),metalness:.75,roughness:.38});
  const steelD=new T.MeshStandardMaterial({color:lin('#5f6a74'),metalness:.75,roughness:.4});
  const conc=new T.MeshStandardMaterial({color:lin('#b3afa7'),roughness:.92});
  const rod=new T.MeshStandardMaterial({color:lin('#9aa4ad'),metalness:.9,roughness:.3});
  const red=new T.MeshStandardMaterial({color:lin('#C8102E'),metalness:.3,roughness:.5});
  const parts=[];
  const HOLES=[[.18,.18],[-.18,.18],[.18,-.18],[-.18,-.18]];
  const holeM=new T.MeshBasicMaterial({color:0x1a1a1a});
  const put=(m,kind,x)=>{m.castShadow=m.receiveShadow=true;m.userData.kind=kind;m.userData.x=x;S.add(m);parts.push(m);return m};
  // I-profile along +y, height L
  const iShape=(h,b,tw,tf)=>{const s=new T.Shape(),hh=h/2,hb=b/2;
    s.moveTo(-hb,-hh);s.lineTo(hb,-hh);s.lineTo(hb,-hh+tf);s.lineTo(tw/2,-hh+tf);s.lineTo(tw/2,hh-tf);s.lineTo(hb,hh-tf);s.lineTo(hb,hh);
    s.lineTo(-hb,hh);s.lineTo(-hb,hh-tf);s.lineTo(-tw/2,hh-tf);s.lineTo(-tw/2,-hh+tf);s.lineTo(-hb,-hh+tf);s.closePath();return s};
  const colG={};
  const column=(x,z,h,kind='col')=>{const k=h.toFixed(2);
    if(!colG[k]){const g=new T.ExtrudeGeometry(iShape(.3,.3,.012,.02),{depth:h,bevelEnabled:false});g.rotateX(-Math.PI/2);colG[k]=g}
    const m=new T.Mesh(colG[k],steel);m.position.set(x,.17,z);put(m,kind,x);
    // 20 mm base plate with 4 holes Ø14 on the footing, anchor studs with washer + nut
    if(!colG.plate){const sh=new T.Shape();sh.moveTo(-.25,-.25);sh.lineTo(.25,-.25);sh.lineTo(.25,.25);sh.lineTo(-.25,.25);sh.closePath();
      for(const [a,b] of HOLES){const h=new T.Path();h.absarc(a,b,.007,0,Math.PI*2,true);sh.holes.push(h)}
      colG.plate=new T.ExtrudeGeometry(sh,{depth:.02,bevelEnabled:true,bevelSize:.002,bevelThickness:.002,bevelSegments:1,curveSegments:20});colG.plate.rotateX(-Math.PI/2);
      colG.stud=new T.CylinderGeometry(.006,.006,.03,12);colG.nut=new T.CylinderGeometry(.011,.011,.01,6);colG.wash=new T.CylinderGeometry(.012,.012,.0025,20)}
    put(new T.Mesh(colG.plate,steelD).translateX(x).translateY(.15).translateZ(z),'found',x);
    for(const [a,b] of HOLES){
      const hole=new T.Mesh(new T.CircleGeometry(.0075,16),holeM);hole.rotation.x=-Math.PI/2;hole.position.set(x+a,.1502,z-b);put(hole,'found',x);
      for(const [g,y] of[[colG.stud,.185],[colG.wash,.17125],[colG.nut,.1775]]){const s=put(new T.Mesh(g,rod).translateX(x+a).translateY(y).translateZ(z-b),'found',x);s.userData.stud=true;s.castShadow=false}}
    return m};
  // generic member between two points, square/I look via box
  const member=(a,b,w,mat,kind)=>{const v=new T.Vector3().subVectors(b,a),L=v.length();
    const m=new T.Mesh(new T.BoxGeometry(w,L,w),mat);m.position.copy(a).addScaledVector(v,.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());return put(m,kind,(a.x+b.x)/2)};
  const V=(x,y,z)=>new T.Vector3(x,y,z);
  const beamI=(x0,y,z0,x1,z1,kind='beam',h=.36)=>{ // horizontal I-beam
    const L=Math.hypot(x1-x0,z1-z0),g=new T.ExtrudeGeometry(iShape(h,.18,.01,.016),{depth:L,bevelEnabled:false});
    const m=new T.Mesh(g,steel);m.position.set(x0,y-h/2,z0);m.lookAt(x1,y-h/2,z1);return put(m,kind,(x0+x1)/2)};

  // ---------- foundations: pads under every column + floor slab ----------
  const pad=(x,z)=>put(new T.Mesh(new T.BoxGeometry(1.4,.5,1.4),conc).translateX(x).translateY(-.1).translateZ(z),'found',x);
  const slab=(x0,x1,z0,z1)=>put(new T.Mesh(new T.BoxGeometry(x1-x0,.15,z1-z0),conc).translateX((x0+x1)/2).translateY(.075).translateZ((z0+z1)/2),'found',(x0+x1)/2);

  // ---------- main hall: 11 portal frames with roof trusses, span 26 m ----------
  const H=9,frames=[];for(let x=0;x<=62;x+=6.2)frames.push(+x.toFixed(2));
  slab(0,62,0,26);
  for(const x of frames){
    for(const z of[0,26]){pad(x,z);column(x,z,H-.15)}
    // truss: top chord, bottom chord, verticals, diagonals
    const yt=H,yb=H-1.5;
    member(V(x,yt,0),V(x,yt,26),.16,steel,'truss');member(V(x,yb,0),V(x,yb,26),.14,steel,'truss');
    for(let z=0,i=0;z<=26.01;z+=2.6,i++){member(V(x,yb,z),V(x,yt,z),.08,steelD,'truss');
      if(z<26)member(V(x,i%2?yt:yb,z),V(x,i%2?yb:yt,z+2.6),.07,steelD,'truss')}
  }
  // purlins along the roof, girts on the walls
  for(let z=0;z<=26.01;z+=2.6)member(V(0,H+.12,z),V(62,H+.12,z),.12,steelD,'purlin');
  for(const y of[3,6])for(const z of[0,26])member(V(0,y,z),V(62,y,z),.12,steelD,'purlin');
  for(const y of[3,6])for(const x of[0,62])member(V(x,y,0),V(x,y,26),.12,steelD,'purlin');
  // X-bracing in the end bays (walls and roof)
  for(const [x0,x1] of[[0,6.2],[55.8,62]]){for(const z of[0,26]){member(V(x0,.3,z),V(x1,H,z),.04,rod,'brace');member(V(x1,.3,z),V(x0,H,z),.04,rod,'brace')}
    member(V(x0,H+.1,0),V(x1,H+.1,13),.04,rod,'brace');member(V(x1,H+.1,0),V(x0,H+.1,13),.04,rod,'brace');
    member(V(x0,H+.1,13),V(x1,H+.1,26),.04,rod,'brace');member(V(x1,H+.1,13),V(x0,H+.1,26),.04,rod,'brace')}

  // ---------- left wing: two-storey frame, raised part for the logo ----------
  slab(0,24,26,40);
  for(const x of[0,6,12,18,24])for(const z of[33,40]){const h=x>=12?10.9:9;pad(x,z);column(x,z,h-.15)}
  for(const x of[0,6,12,18,24]){beamI(x,4.5,26,x,40);beamI(x,x>=12?10.9:9,26,x,40)}
  for(const z of[26,33,40]){beamI(0,4.5,z,24,z);beamI(0,9,z,12,z);beamI(12,10.9,z,24,z)}
  for(const x of[12,18,24])column(x,26,10.9-9-.05).position.y=9.02; // posts up to the raised roof
  for(const z of[33,40]){member(V(0,.3,40),V(6,4.5,40),.04,rod,'brace');member(V(6,.3,40),V(0,4.5,40),.04,rod,'brace')}

  // ---------- office strip along the courtyard + glass corner ----------
  slab(24,63,26,28.6);
  const ox=[29,35,41,47,53,59,63];
  for(const x of ox){pad(x,28.4);column(x,28.4,8.6-.15)}
  for(const z of[14,20])pad(63,z),column(63,z,8.6-.15);
  beamI(29,4.2,28.4,63,28.4);beamI(29,8.6,28.4,63,28.4);beamI(63,8.6,14,63,28.4);beamI(63,4.2,14,63,28.4);
  for(const x of ox){beamI(x,4.2,26,x,28.4);beamI(x,8.6,26,x,28.4)}

  // ---------- canopy over the courtyard ----------
  for(const [x,z] of[[40.2,36.8],[40.2,32]]){pad(x,z);column(x,z,4.6)}
  beamI(27.6,4.8,32,40.6,32);beamI(27.6,4.8,37,40.6,37);beamI(40.4,4.8,27.2,40.4,37.2);
  for(let x=29;x<40;x+=2.6)member(V(x,4.9,27.2),V(x,4.9,37.2),.1,steelD,'purlin');

  return parts;
}
