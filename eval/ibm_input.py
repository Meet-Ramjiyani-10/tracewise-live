import duckdb
def prepare_ibm(path):
    c=duckdb.connect(config={'threads':3,'memory_limit':'900MB'})
    c.read_csv(str(path),normalize_names=True,all_varchar=True).create_view('raw_aml')
    tot=c.execute("""select count(*),sum(is_laundering::int),count(*) filter(where payment_currency='Rupee') from raw_aml""").fetchone()
    print(tot,flush=True)
    c.execute("""create temp table eligible as select strptime(timestamp,'%Y/%m/%d %H:%M') as t,
    from_bank||'_'||account as source,to_bank||'_'||account_1 as target,
    cast(amount_paid as decimal(18,2)) as amount,is_laundering::int as truth
    from raw_aml where payment_currency='Rupee' and receiving_currency='Rupee'
    and (from_bank<>to_bank or account<>account_1) and amount_paid::double between 0.01 and 10000000000""")
    n=c.execute('select count(*) from eligible').fetchone()[0]
    assert n>0

    return c,tot,n
