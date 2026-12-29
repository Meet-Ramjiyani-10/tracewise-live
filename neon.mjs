import {neon} from '@neondatabase/serverless'
import {readFileSync} from 'node:fs'
const {sql,args}=JSON.parse(readFileSync(0,'utf8'))
const client=neon(process.env.DATABASE_URL)
const rows=await client.query(sql,args)
process.stdout.write(JSON.stringify(rows.map(row=>row.result)))
