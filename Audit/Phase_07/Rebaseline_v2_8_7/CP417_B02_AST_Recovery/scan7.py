"""Source-only seven-category AST scanner. No application import or execution."""
import ast, builtins, collections, hashlib, json, pathlib, sys
BASE='eb43ea730e82f4002ab51b214a7775b8afd4d160'
CATS=['branches','comparisons','arithmetic','calls','accesses','effects','exits']
SCOPE=(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef,ast.Lambda,ast.ListComp,ast.SetComp,ast.DictComp,ast.GeneratorExp)
PARAM=(ast.FunctionDef,ast.AsyncFunctionDef,ast.Lambda)
BRANCH={'If':['true','false'],'IfExp':['true','false'],'While':['true','false'],'For':['next','exhausted'],'AsyncFor':['next','exhausted'],'Try':['normal','exception'],'TryStar':['normal','exception'],'ExceptHandler':['match','no_match'],'With':['enter','exit','exception_suppression_possible'],'AsyncWith':['enter','exit','exception_suppression_possible'],'Assert':['true','raise'],'NamedExpr':['bind'],'Yield':['suspend','resume'],'YieldFrom':['delegate','resume'],'comprehension':['next','exhausted']}
MUT=set('add append clear difference_update discard extend insert pop remove replace set setdefault sort update'.split())
IO=set('print open read read_bytes read_text readline write write_bytes write_text dump dumps load loads replace exit'.split())
# Pinned candidate scopes from exact source identity or historic report on unchanged blob.
EXTERNAL={'pipeline.position_rules':{'calculate_positions':'engine/pipeline/position_rules.py:292:0:calculate_positions'},'direction_policy':{'policy_for':'engine/pipeline/direction_policy.py:49:0:policy_for'},'lifecycle_engine':{'sequence_priority':'engine/pipeline/lifecycle_engine.py:37:0:sequence_priority'}}
ALLOWED=set('Module Expr Constant Import ImportFrom alias Assign Name Call Attribute If Compare NotIn List Load Store FunctionDef arguments arg Return keyword AnnAssign Subscript Tuple ClassDef IfExp Eq Lt Gt Raise Set Dict For BoolOp Or And Is IsNot In GtE LtE Continue BinOp Add Sub Mult BitOr Not UnaryOp ListComp GeneratorExp comprehension Lambda Yield Break While NotEq USub JoinedStr FormattedValue AugAssign Del Delete ExceptHandler NamedExpr Nonlocal Slice Try With withitem Mod'.split())
def span(n):
    if isinstance(n,ast.comprehension): n=n.target
    return [n.lineno,n.col_offset,n.end_lineno,n.end_col_offset]
def shape(n):
    if isinstance(n,ast.Name): return n.id
    if isinstance(n,ast.Attribute): return shape(n.value)+'.'+n.attr
    if isinstance(n,ast.Subscript): return shape(n.value)+'[]'
    if isinstance(n,ast.Call): return shape(n.func)+'()'
    return '<'+type(n).__name__+'>'
def scan(path,b,old=False):
    external=dict(EXTERNAL)
    lines=([213,336,3738,63,1974,1897,55] if old else [216,339,3778,66,1977,1900,58])
    external['trading_pipeline']={name:f'engine/bridge/trading_pipeline.py:{line}:0:{name}' for name,line in zip(['LiveMarketBuckets','LiveMarketViews','calculate_live_from_buckets','emit_progress','load_engines','parse_arguments','progress_events_to'],lines)}
    tree=ast.parse(b,filename=path)
    unsupported=sorted({type(n).__name__ for n in ast.walk(tree)}-ALLOWED)
    if unsupported: raise ValueError(f'Unsupported AST kinds: {unsupported}')
    nodes=[]; scopes=[{'id':path+':0:0:Module','kind':'Module','name':'Module','loc':[0,0,0,0],'parent':None,'children':[],'path':path}]; rows={k:[] for k in CATS}; ids=collections.Counter(); data=[]; imports={}; parents=[None]; scope_defs=collections.defaultdict(dict); filters={}
    def visit(n,sc=0,st=None):
        kind=type(n).__name__; i=None
        if hasattr(n,'lineno') or isinstance(n,ast.comprehension):
            i=len(nodes)
            if isinstance(n,ast.stmt): st=i
            loc=span(n); key=f'{loc[0]}:{loc[1]}:{kind}'; ord=ids[key]; ids[key]+=1
            nodes.append([key+(f':{ord}' if ord else ''),kind,loc,sc,st]);data.append(n)
        if isinstance(n,(ast.Import,ast.ImportFrom)):
            for a in n.names:
                imports[(sc,a.asname or a.name)]=(n.module if isinstance(n,ast.ImportFrom) else a.name, n.level if isinstance(n,ast.ImportFrom) else 0)
        if isinstance(n,SCOPE):
            child=len(scopes);name=getattr(n,'name',kind); sid=f'{path}:{n.lineno}:{n.col_offset}:{name}';scopes[sc]['children'].append(sid); parents.append(sc)
            meta={'id':sid,'kind':kind,'name':name,'loc':span(n),'parent':scopes[sc]['id'],'children':[],'path':path}
            if isinstance(n,PARAM):
                a=n.args;meta.update(decorators=[shape(v) for v in getattr(n,'decorator_list',[])],parameters={'keyword_default_presence':[v is not None for v in a.kw_defaults],'kwarg':a.kwarg.arg if a.kwarg else None,'kwonly':[x.arg for x in a.kwonlyargs],'positional':[x.arg for x in a.args],'positional_default_count':len(a.defaults),'posonly':[x.arg for x in a.posonlyargs],'vararg':a.vararg.arg if a.vararg else None},return_annotation_present=getattr(n,'returns',None) is not None)
            elif isinstance(n,ast.ClassDef): meta.update(bases=[shape(v) for v in n.bases],decorators=[shape(v) for v in n.decorator_list])
            scopes.append(meta)
            if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef)): scope_defs[sc][name]=child
            if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)):
                visit(n.args,sc,st)
                for sub in n.body: visit(sub,child,st)
                for sub in n.decorator_list: visit(sub,sc,st)
                if n.returns: visit(n.returns,sc,st)
                for sub in n.type_params: visit(sub,sc,st)
            elif isinstance(n,ast.ClassDef):
                for sub in n.bases+n.keywords: visit(sub,sc,st)
                for sub in n.body: visit(sub,child,st)
                for sub in n.decorator_list+n.type_params: visit(sub,sc,st)
            elif isinstance(n,ast.Lambda): visit(n.args,sc,st);visit(n.body,child,st)
            else:
                for sub in ast.iter_child_nodes(n): visit(sub,child,st)
        else:
            if isinstance(n,ast.comprehension):
                for f in n.ifs: filters[id(f)]=True
            for sub in ast.iter_child_nodes(n): visit(sub,sc,st)
    visit(tree)
    def resolution(n,sc):
        name=shape(n.func)
        if isinstance(n.func,ast.Name):
            s=sc
            while s is not None:
                if name in scope_defs[s]: return 'LEXICAL_CANDIDATE',[scopes[scope_defs[s][name]]['id']]
                if (s,name) in imports:
                    mod,_=imports[s,name]; cand=external.get(mod,{}).get(name)
                    return ('IMPORTED_INTERNAL_CANDIDATE',[cand]) if cand else ('IMPORTED_EXTERNAL_OR_DYNAMIC',[])
                s=parents[s]
            if hasattr(builtins,name): return 'BUILTIN_CANDIDATE',[]
        if isinstance(n.func,ast.Attribute) and isinstance(n.func.value,ast.Name):
            base=n.func.value.id; s=sc
            while s is not None:
                if (s,base) in imports:
                    return 'IMPORTED_EXTERNAL_OR_DYNAMIC',[]
                s=parents[s]
        if isinstance(n.func,ast.Attribute) and isinstance(n.func.value,ast.Name) and n.func.value.id in ('self','cls'):
            s=sc
            while s is not None and scopes[s]['kind']!='ClassDef': s=parents[s]
            if s is not None and n.func.attr in scope_defs[s]: return 'SELF_CLASS_CANDIDATE',[scopes[scope_defs[s][n.func.attr]]['id']]
            return 'UNRESOLVED_INHERITED_OR_DYNAMIC',[]
        return 'UNRESOLVED_DYNAMIC',[]
    for i,(meta,n) in enumerate(zip(nodes,data)):
        sid,kind,loc,sc,st=meta
        if id(n) in filters: rows['branches'].append([path+':'+sid+':filter',sc,'ComprehensionFilter',['accept','skip']])
        if kind in BRANCH: rows['branches'].append([i,sc,kind,BRANCH[kind]])
        elif isinstance(n,ast.BoolOp): rows['branches'].append([i,sc,kind,[f'operand_{k}_{suffix}' for k in range(len(n.values)-1) for suffix in ('continue','short_circuit')]])
        elif isinstance(n,ast.Compare) and len(n.ops)>1: rows['branches'].append([i,sc,kind,[f'comparison_{k}_{suffix}' for k in range(len(n.ops)-1) for suffix in ('continue','short_circuit')]])
        if isinstance(n,ast.Compare): rows['comparisons'].append([i,sc,[type(o).__name__ for o in n.ops]])
        if isinstance(n,(ast.BinOp,ast.UnaryOp,ast.AugAssign)): rows['arithmetic'].append([i,sc,type(n.op).__name__])
        if isinstance(n,ast.Call):
            name=shape(n.func);res,cand=resolution(n,sc); rows['calls'].append([i,sc,name,res,cand,len(n.args),[k.arg for k in n.keywords]])
            term=name.split('.')[-1];flags=[]
            if term in MUT:flags.append('POTENTIAL_MUTATION')
            if term in IO:flags.append('POTENTIAL_IO_OR_RUNTIME_BOUNDARY')
            if res.startswith('UNRESOLVED'):flags.append('DYNAMIC_EFFECT_UNKNOWN')
            if flags: rows['effects'].append([i,sc,name,flags])
        if isinstance(n,(ast.Name,ast.Attribute,ast.Subscript)):
            rows['accesses'].append([i,sc,st,type(n.ctx).__name__,shape(n)])
            if isinstance(n,(ast.Attribute,ast.Subscript)) and isinstance(n.ctx,(ast.Store,ast.Del)):
                rows['effects'].append([i,sc,shape(n),['EXPLICIT_OBJECT_MUTATION' if isinstance(n.ctx,ast.Store) else 'EXPLICIT_OBJECT_DELETE']])
        if isinstance(n,ast.Nonlocal): rows['effects'].append([i,sc,','.join(n.names),['NONLOCAL_DECLARATION']])
        if isinstance(n,ast.AugAssign):rows['effects'].append([i,sc,shape(n.target),['AUGMENTED_ASSIGNMENT_READ_WRITE_POSSIBLE_INPLACE']])
        if isinstance(n,(ast.Return,ast.Raise,ast.Continue,ast.Break,ast.Yield,ast.YieldFrom)):
            rows['exits'].append([i,sc,kind,shape(n.exc) if isinstance(n,ast.Raise) and n.exc is not None else None])
    # Independent walk verifies node multiset and category coverage that does not depend on inferred call/effect policy.
    walk=list(ast.walk(tree));allnodes=[n for n in walk if hasattr(n,'lineno') or isinstance(n,ast.comprehension)]
    assert collections.Counter((type(n).__name__,tuple(span(n))) for n in allnodes)==collections.Counter((n[1],tuple(n[2])) for n in nodes)
    for cat,types in {'comparisons':(ast.Compare,), 'arithmetic':(ast.BinOp,ast.UnaryOp,ast.AugAssign), 'calls':(ast.Call,), 'accesses':(ast.Name,ast.Attribute,ast.Subscript),'exits':(ast.Return,ast.Raise,ast.Continue,ast.Break,ast.Yield,ast.YieldFrom)}.items():
        assert len(rows[cat])==sum(isinstance(n,types) for n in walk)
    assert len(rows['branches'])==sum(type(n).__name__ in BRANCH or isinstance(n,ast.BoolOp) or isinstance(n,ast.Compare) and len(n.ops)>1 for n in walk)+sum(len(n.ifs) for n in walk if isinstance(n,ast.comprehension))
    assert len({n[0] for n in nodes})==len(nodes)
    idx={path+':'+n[0]:i for i,n in enumerate(nodes)}
    for cat in CATS:
        for r in rows[cat]:
            i=r[0] if isinstance(r[0],int) else idx[r[0].removesuffix(':filter')]
            assert 0<=i<len(nodes) and r[1]==nodes[i][3]
    return {'path':path,'baseline':BASE,'source_blob':hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest(),'source_sha256':hashlib.sha256(b).hexdigest(),'source_bytes':len(b),'scope_records':scopes,'nodes':nodes,**rows}

def norm(v): return json.dumps(v,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode()
if __name__=='__main__':
    root=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else pathlib.Path(__file__).parent)
    for path in sys.argv[2:] or ['engine/pipeline/__init__.py','engine/pipeline/direction_policy.py','engine/buy_algorithm.py','engine/sell_algorithm.py','engine/pipeline/position_rules.py']:
        b=(root/path).read_bytes(); r=scan(path,b); assert norm(r)==norm(scan(path,b)); out=root/(path.replace('/','_')+'.json');out.write_bytes(norm(r));print(json.dumps({'path':path,'source_blob':r['source_blob'],'nodes':len(r['nodes']),'scopes':len(r['scope_records']),'counts':{k:len(r[k]) for k in CATS},'digests':{k:hashlib.sha256(norm(r[k])).hexdigest() for k in ['nodes','scope_records',*CATS]},'output_sha256':hashlib.sha256(norm(r)).hexdigest(),'bytes':len(norm(r))}))
