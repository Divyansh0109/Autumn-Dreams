import { access,readFile } from 'node:fs/promises';
import { INITIAL_SCENES } from '../lib/initial-scenes.js';
const required=['public/index.html','public/app.js','public/style.css','public/scenes.js','public/hero.png','public/fonts/display.ttf','public/fonts/display-italic.ttf','public/fonts/lora.ttf','public/fonts/lora-italic.ttf','public/fonts/sans.ttf','api/studio.js','supabase/schema.sql','supabase/shire-migration.sql','vercel.json'];
for(const f of required)await access(new URL('../'+f,import.meta.url));
const config=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
if(config.outputDirectory!=='public')throw Error('Output directory mismatch.');
if(INITIAL_SCENES.length!==1||INITIAL_SCENES[0].name!=='The Park Bench'||!INITIAL_SCENES[0].summary.includes('Scene 1 introduces Leo')||!INITIAL_SCENES[0].body.includes('People are plural, Maple.'))throw Error('Scene 1 missing.');
console.log('Build ready: public/ contains the complete reader and Scene 1; api/studio.js contains the Vercel API.');
