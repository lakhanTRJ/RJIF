
(function(){
  var svg=document.getElementById('plan');if(!svg)return;
  var box=svg.closest('.plan-box')||svg.parentElement;
  var W=900,H=450,MIN=W/5,vb={x:0,y:0,w:W,h:H};
  var ctl=document.createElement('div');ctl.className='zoomctl';
  ctl.innerHTML='<button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" aria-label="Show the whole plan" style="font-size:14px">⤢</button>';
  box.appendChild(ctl);
  var hint=document.createElement('div');hint.className='zoomhint';hint.textContent='Pinch or use + to zoom';box.appendChild(hint);
  function clamp(){vb.w=Math.min(W,Math.max(MIN,vb.w));vb.h=vb.w*H/W;vb.x=Math.min(W-vb.w,Math.max(0,vb.x));vb.y=Math.min(H-vb.h,Math.max(0,vb.y));}
  function apply(){clamp();svg.setAttribute('viewBox',vb.x+' '+vb.y+' '+vb.w+' '+vb.h);var z=vb.w<W-1;svg.classList.toggle('zoomed',z);
    svg.style.touchAction=z?'none':'pan-x pan-y';ctl.querySelector('[data-z=out]').disabled=!z;ctl.querySelector('[data-z=reset]').disabled=!z;ctl.querySelector('[data-z=in]').disabled=vb.w<=MIN+1;hint.style.display=z?'none':'';}
  function pt(cx,cy){var r=svg.getBoundingClientRect();return {x:vb.x+(cx-r.left)/r.width*vb.w,y:vb.y+(cy-r.top)/r.height*vb.h};}
  function zoomAt(f,p){var nw=Math.min(W,Math.max(MIN,vb.w/f)),k=nw/vb.w;vb.x=p.x-(p.x-vb.x)*k;vb.y=p.y-(p.y-vb.y)*k;vb.w=nw;vb.h=nw*H/W;apply();}
  function centre(){return {x:vb.x+vb.w/2,y:vb.y+vb.h/2};}
  ctl.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var z=b.getAttribute('data-z');
    if(z==='in')zoomAt(1.6,centre());else if(z==='out')zoomAt(1/1.6,centre());else{vb={x:0,y:0,w:W,h:H};apply();}});
  svg.addEventListener('wheel',function(e){if(!(e.ctrlKey||e.metaKey))return;e.preventDefault();zoomAt(Math.exp(-e.deltaY*0.01),pt(e.clientX,e.clientY));},{passive:false});
  var ptrs={},start=null,moved=false;
  svg.addEventListener('pointerdown',function(e){ptrs[e.pointerId]={x:e.clientX,y:e.clientY};var ids=Object.keys(ptrs);
    if(ids.length===2){var a=ptrs[ids[0]],b=ptrs[ids[1]];start={d:Math.hypot(a.x-b.x,a.y-b.y),w:vb.w,mid:pt((a.x+b.x)/2,(a.y+b.y)/2)};}
    else if(ids.length===1){start={x:e.clientX,y:e.clientY,vx:vb.x,vy:vb.y};moved=false;}});
  svg.addEventListener('pointermove',function(e){if(!ptrs[e.pointerId])return;ptrs[e.pointerId]={x:e.clientX,y:e.clientY};var ids=Object.keys(ptrs);
    if(ids.length===2&&start&&start.d){var a=ptrs[ids[0]],b=ptrs[ids[1]],d=Math.hypot(a.x-b.x,a.y-b.y);if(d>0){var nw=start.w*start.d/d,k=nw/vb.w;vb.x=start.mid.x-(start.mid.x-vb.x)*k;vb.y=start.mid.y-(start.mid.y-vb.y)*k;vb.w=nw;vb.h=nw*H/W;apply();}moved=true;e.preventDefault();}
    else if(ids.length===1&&start&&start.vx!==undefined&&vb.w<W-1){var dx=e.clientX-start.x,dy=e.clientY-start.y;if(Math.abs(dx)+Math.abs(dy)>6){moved=true;svg.classList.add('dragging');}
      if(moved){var r=svg.getBoundingClientRect();vb.x=start.vx-dx/r.width*vb.w;vb.y=start.vy-dy/r.height*vb.h;apply();e.preventDefault();}}});
  function end(e){delete ptrs[e.pointerId];svg.classList.remove('dragging');var ids=Object.keys(ptrs);if(ids.length===1){var p=ptrs[ids[0]];start={x:p.x,y:p.y,vx:vb.x,vy:vb.y};}else if(!ids.length)start=null;}
  svg.addEventListener('pointerup',end);svg.addEventListener('pointercancel',end);svg.addEventListener('pointerleave',end);
  svg.addEventListener('click',function(e){if(moved){e.stopPropagation();e.preventDefault();moved=false;}},true);
  apply();
})();
