"""Train with uniform time dilation. Never use account labels to choose delays."""
import json
import pandas as pd
from develop_flow import OUT, SPECS, matrix, generate, fit, cols, MONO_FULL, best_f1_threshold, score_dict


def sample(seed, start, end, scale):
    df, truth = generate(seed=seed)
    part = df[df.minute.between(start*1440,end*1440-1)].copy()
    part['minute'] = (part.minute - start*1440)*scale
    x = matrix(part)
    return x, truth.set_index('account').loc[x.index,'label']


def stack(spec, start, end):
    return tuple(pd.concat(group,ignore_index=True) for group in zip(
        *(sample(seed,start,end,scale) for seed,scale in spec)))


def train():
    train_spec = [(41,1),(101,1),(102,4),(103,8),(104,12)]
    val_spec = [(201,1),(202,1),(203,5),(204,9)]
    tr,y = stack(train_spec,0,24)
    va,v = stack(val_spec,24,42)
    results = {}
    for key in ['extended','both']:
        extra = SPECS[key]
        name = 'paced_'+key
        features = cols+extra
        m = fit(tr[features],y,mono=MONO_FULL+(1,)*len(extra))
        p = m.predict_proba(va[features])[:,1]
        stats = score_dict(v,p,best_f1_threshold(v,p))
        stats.pop('curve')
        results[name] = stats
        print(name,stats,flush=True)
        m.save_model(OUT/(name+'.json'))
    winner = max(results,key=lambda k: results[k]['f1'])
    config = json.loads((OUT/'selection.json').read_text())
    config.update(selected=winner,train=train_spec,validation_ledgers=val_spec)
    config['validation'].update(results)
    (OUT/'paced.json').write_text(json.dumps(config,indent=2))


if __name__ == '__main__':
    train()
