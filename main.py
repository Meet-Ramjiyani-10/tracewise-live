import sys,streamlit as st,pandas as pd
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from build import render,P
from adapter import prepare,run,FIELDS
st.set_page_config(page_title='Tracewise',layout='wide',initial_sidebar_state='expanded')
st.markdown('<style>.block-container{padding:3rem 0 0;max-width:none}</style>',unsafe_allow_html=True)
s=st.session_state
with st.sidebar:
 st.title('Ledger import')
 st.caption('Synthetic INR only • export notes before replacing data')
 st.download_button('Sample CSV',(P/'transfers.csv').read_bytes(),'transfers.csv',on_click='ignore')
 if st.button('Restore sample'):
  s.clear();st.rerun()
 f=st.file_uploader('Upload synthetic CSV',type='csv',max_upload_size=8)
 if f:
  try:
   raw=pd.read_csv(f,dtype=str,keep_default_na=False,nrows=60001)
   st.dataframe(raw.head(5))
   mapping={}
   for k in FIELDS+['tx']:
    opts=['—']+list(raw.columns)
    default=next((x for x in opts if x.lower() in ([k,'transaction_id','txid'] if k=='tx' else [k])),'—')
    val=st.selectbox(k if k!='tx' else 'Transaction ID (optional)',opts,index=opts.index(default))
    if val!='—':mapping[k]=val
   w=st.slider('Window (min)',10,90,45);k=st.slider('Fan threshold',3,10,3)
   if not set(FIELDS)<=mapping.keys():st.warning('Map all six required fields.')
   else:
    d,errors=prepare(raw,mapping)
    if errors:
     st.error(f'{len(errors)} input errors');st.dataframe(pd.DataFrame(errors[:100],columns=['Row','Column','Issue']))
    elif st.button('Run investigation',type='primary'):
     with st.spinner('Scoring accounts'):s.active=run(d,w,k)
  except Exception as e:st.error(str(e))
 data=s.get('active')
 st.info(f"Active import • {len(data['events'])} transfers • {len(data['accounts'])} accounts • {data['elapsed']} ms • {data['window']} min • fan ≥ {data['fan']}" if data else 'Active synthetic sample • 45 min • fan ≥ 3')
 st.caption('Search up to 6 hops and 160 extensions per start. Validation is sample-only.')
st.iframe(render(data),height=935)

