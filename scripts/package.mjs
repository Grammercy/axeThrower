import { copyFileSync, mkdirSync } from 'node:fs'

mkdirSync('exports',{ recursive:true })
copyFileSync('dist/index.html','exports/axe-throw.html')
