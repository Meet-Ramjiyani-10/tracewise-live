"""Paired tests of frozen models. No fitting, threshold changes or artifact replacement."""
import json
import sys
import numpy as np
import pandas as pd
from xgboost import XGBClassifier
from develop_flow import OUT, cohorts, matrix, score_dict
from eval.stress import scenario


def load_models(paced=False):
    config = json.loads((OUT/('paced.json' if paced else 'selection.json')).read_text())
    models = {}
    for name in dict.fromkeys(['baseline',config['selected']]):
        m = XGBClassifier()
        m.load_model(OUT/(name+'.json'))
        models[name] = (m, config['validation'][name]['threshold'])
    return models


def predict(x, models):
    return {name: model.predict_proba(x[model.get_booster().feature_names])[:,1]
            for name,(model,_) in models.items()}


def compare(x, y, models):
    scores = {}
    for name, p in predict(x,models).items():
        result = score_dict(y,p,models[name][1])
        result.pop('curve')
        result['hits50'] = int(np.asarray(y)[np.argsort(-p,kind='stable')[:50]].sum())
        scores[name] = result
    return scores


def synthetic(models, paced=False):
    seeds = range(801,811) if paced else range(501,511)
    out = {}
    for seed in [41,*seeds]:
        (x,y), = cohorts(seed, [(42,60)])
        out[str(seed)] = compare(x,y,models)
        if seed == 41:
            saved = json.loads((OUT.parent/'models/casebook.json').read_text())
            for name, p in predict(x,models).items():
                if name == 'baseline':
                    np.testing.assert_allclose(p*100,[saved['accounts'][a]['score'] for a in x.index],atol=1e-5)
                out[str(seed)][name]['controls'] = pd.Series(p*100,index=x.index).loc[
                    ['A2573','A2574','A2575','A2576']].to_dict()
    out['fresh_mean'] = {name:pd.DataFrame([out[str(s)][name] for s in seeds]).mean().to_dict()
                         for name in models}
    for slow in [False,True]:
        xs,ys = [],[]
        for seed in ([1101,1102,1103] if paced else [723,881,997]):
            df, positive, _ = scenario(seed,slow=slow)
            x = matrix(df)
            xs.append(x)
            ys.extend(x.index.isin(positive).astype(int))
        out['slow' if slow else 'mixed'] = compare(pd.concat(xs),ys,models)
    return out


def external(path, models):
    from eval.ibm_input import prepare_ibm
    db,_,n = prepare_ibm(path)
    batches = []
    for day, in db.execute('select distinct t::date from eligible order by 1').fetchall():
        df = db.execute("""select source,target,amount,
            date_diff('minute',min(t) over(),t) as minute,truth
            from eligible where t::date=? order by t,source,target,amount""",[day]).df()
        df['device'] = 'NO_LINK_' + df.index.astype(str)
        df['beneficiary'] = df.target
        truth = df.pop('truth').groupby(df.source).max()
        x = matrix(df)
        daily = pd.DataFrame(predict(x,models),index=x.index).loc[truth.index]
        daily['truth'] = truth
        batches.append(daily)
    db.close()
    senders = pd.concat(batches).groupby(level=0).max()
    result = {'eligible_rows':n}
    for name, (_,cut) in models.items():
        stats = score_dict(senders.truth,senders[name],cut)
        stats.pop('curve')
        result[name] = stats
    return result


if __name__ == '__main__':
    paced = '--paced' in sys.argv
    if paced: sys.argv.remove('--paced')
    models = load_models(paced)
    if len(sys.argv)>1:
        report = external(sys.argv[1],models)
        print(report)
        target = 'external'
    else:
        report = synthetic(models, paced)
        for key in ['41','fresh_mean','mixed','slow']:
            print(key,report[key])
        target = 'paired'
    if paced: target = 'paced_' + target
    (OUT/(target+'.json')).write_text(json.dumps(report,indent=2))
