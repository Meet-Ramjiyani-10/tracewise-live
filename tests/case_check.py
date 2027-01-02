import os,uuid,sys
from pathlib import Path
from fastapi.testclient import TestClient
from server import app
c=TestClient(app)
headers={'X-Workspace':str(uuid.uuid4())}
def test_revision():
 data=dict(account='001',status='Investigate',analyst='Reviewer A',note='Check transfer purpose.',score=20,threshold=32,
  summary='Synthetic walkthrough. Example only.',context='Automated integration test',trail=['T2 / 03 to 001 / INR 94'],checks=['Check for a refund.'])
 r=c.post('/api/cases',json=data,headers=headers)
 assert r.status_code==200,r.text
 path='/api/cases/'+r.json()['id']
 assert c.get(path,headers={'X-Workspace':str(uuid.uuid4())}).status_code==404
 update=dict(analyst='Reviewer B',note='Request source statements.',status='Request records',revision=1)
 assert c.post(path,json=update,headers=headers).json()['rev']==2
 assert c.post(path,json=update,headers=headers).status_code==409
 assert len(c.get(path,headers=headers).json())==2
 assert c.get(path+'/report',headers=headers).content.startswith(b'%PDF')
if __name__=='__main__':test_revision()
