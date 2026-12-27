// Deterministic fixture data. Only evaluated in the restricted guest.
function App(){
  const start={cells:[2,2].concat(Array(14).fill(0)),score:0};
  const state=React.useState(start),game=state[0],set=state[1];
  React.useEffect(function(){
    function move(event){
      const key=event.key;
      if(!/^Arrow/.test(key))return;
      const vertical=/Up|Down/.test(key),reverse=/Right|Down/.test(key);
      set(function(old){
        const cells=old.cells.slice();let score=old.score;
        for(let line=0;line<4;line++){
          const indices=[0,1,2,3].map(function(j){return vertical?line+j*4:line*4+j});
          if(reverse)indices.reverse();
          const values=indices.map(function(i){return cells[i]}).filter(Boolean);
          indices.forEach(function(i){let value=values.shift()||0;if(value===values[0]){value+=values.shift();score+=value}cells[i]=value});
        }
        if(cells.join()===old.cells.join())return old;
        cells[cells.indexOf(0)]=2;
        return {cells:cells,score:score};
      });
    }
    window.addEventListener('keydown',move);
    return function(){window.removeEventListener('keydown',move)};
  },[]);
  const h=React.createElement;
  return h('main',null,h('output',{id:'score'},game.score),h('button',{onClick:function(){set(start)}},'Restart'),h('div',{className:'grid'},game.cells.map(function(v,i){return h('div',{className:'cell',key:i},v||'')})));
}
