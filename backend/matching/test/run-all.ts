// O Node 22 não aceita diretório em `node --test <dir>`: ele resolve o diretório
// como módulo (via package.json "main") — e este arquivo carrega todos os testes.
// Assim `node --experimental-strip-types --test backend/matching/test/` funciona
// no Node 22 e também em versões que expandem o diretório (que ignoram este arquivo,
// pois ele não casa com *.test.ts).
import './insertion.test.ts';
import './match.test.ts';
import './pricing.test.ts';
import './travel.test.ts';
import './match-search.test.ts';
import './match-limits.test.ts';
import './ride-publish.test.ts';
