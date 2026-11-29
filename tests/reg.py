import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs=[]
        ctx = await b.new_context(viewport={'width':1366,'height':900})
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto('file://'+__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/Vendas.html'); await pg.wait_for_timeout(300)
        await pg.evaluate("cfg.otp=false;startSession('83911110000');store.set('admAcc',{nome:'T',h:'x'});store.set('admRem','x')")
        # granel via product page
        await pg.evaluate("location.hash='#/c/granel'"); await pg.wait_for_timeout(300)
        await pg.locator('#grid .golink').first.click(); await pg.wait_for_timeout(300)
        print('granel selected:', await pg.locator('#prodDetail .gchip').get_attribute('aria-pressed'))
        for _ in range(3): await pg.locator('#prodDetail [data-q="1"]').click()
        print('kg:', await pg.locator('#prodDetail .step span').inner_text())
        await pg.locator('#prodDetail [data-add]').click()
        # medicamento single var quick add from category (Antipulgas Gatos Pipeta)
        await pg.evaluate("location.hash='#/c/medicamentos'"); await pg.wait_for_timeout(300)
        btn = pg.locator('#grid .prod.mini button[data-add]').first; await btn.click(); await pg.wait_for_timeout(200)
        print('cart count:', await pg.locator('#cartCountTop').inner_text())
        await pg.evaluate("location.hash='#/finalizar'"); await pg.wait_for_timeout(300)
        await pg.fill('#oFone','83911110000'); await pg.fill('#oNome','Duda'); await pg.locator('#coNext').click()
        await pg.locator('input[name=mode][value=retirada]').check() if False else None
        await pg.fill('#oEnd','Rua H, 9'); await pg.fill('#oBairro','Centro'); await pg.locator('#coNext').click(); await pg.wait_for_timeout(1500)
        await pg.locator('#oProg').check(); await pg.locator('input[name=pay][value="Cartão na entrega"]').check(); await pg.wait_for_timeout(200)
        print('dose box:', await pg.locator('#doseBox').inner_text())
        await pg.locator('#confirmBtn').click(); await pg.wait_for_timeout(500); await pg.locator('#done [data-close]').click()
        # admin status in other tab
        adm = await ctx.new_page(); await adm.goto('file://'+__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__)))+'/Vendas.html#/loja'); await adm.wait_for_timeout(300)
        await adm.locator('[data-tab=orders]').click(); await adm.locator('#orderList summary').first.click()
        await adm.locator('[data-st=preparo]').click(); await adm.locator('[data-st=saiu]').click(); await pg.wait_for_timeout(400)
        print('home status:', await pg.locator('#lastOrder .stat').inner_text())
        await pg.locator('[data-lo=recebi]').click(); await pg.wait_for_timeout(300)
        print('after recebi:', await pg.locator('#lastOrder .stat').inner_text())
        # program due
        await pg.evaluate("""(()=>{const p=JSON.parse(localStorage.getItem('vendas.programs')); p[0].next=new Date().toISOString(); localStorage.setItem('vendas.programs',JSON.stringify(p));})()""")
        await pg.reload(); await pg.evaluate("cfg.otp=false;startSession('83911110000');store.set('admAcc',{nome:'T',h:'x'});store.set('admRem','x')"); await pg.wait_for_timeout(300)
        await pg.locator('[data-pa=go]').click(); await pg.wait_for_timeout(400)
        print('prog checkout hash:', await pg.evaluate('location.hash'), '| from:', (await pg.locator('#progFrom').inner_text())[:40])
        # BF preview
        await pg.evaluate("sessionStorage.setItem('vendas.bfPreview','1'); location.hash='#/'"); await pg.reload(); await pg.evaluate("cfg.otp=false;startSession('83911110000');store.set('admAcc',{nome:'T',h:'x'});store.set('admRem','x')"); await pg.wait_for_timeout(500)
        print('bf tile:', await pg.locator('#catTrack .c-bf').count() > 0, '| vit:', await pg.locator('#vitTitle').inner_text())
        await pg.screenshot(path='reg_bf.png')
        # meus pedidos + pedir de novo
        await pg.locator('#myBtn').click(); await pg.wait_for_timeout(300)
        await pg.locator('#myList summary').first.click(); await pg.locator('[data-again]').first.click(); await pg.wait_for_timeout(300)
        print('reorder hash:', await pg.evaluate('location.hash'))
        print('errors', errs); await b.close()
asyncio.run(main())
