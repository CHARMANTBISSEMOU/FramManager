const test=require('node:test'),a=require('node:assert/strict');
const {safeConsoleUrl:f}=require('../mobile/features/access/admin-console-url.cjs');
test('aucun accès par défaut ni transmission d’identifiant ou redirection fournie par la route',()=>{
 for(const x of [undefined,'http://example.com/admin/','https://evil.invalid/?token=secret','https://name@admin.example.com/','https://admin.example.com/#token','https://admin.example.com/redirect','https://127.0.0.1/','javascript:alert(1)'])a.equal(f(x),null);
 a.equal(f('https://admin.example.com/'),'https://admin.example.com/');
});
