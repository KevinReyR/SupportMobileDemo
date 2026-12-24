const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { PDFDocument, PDFName, PDFDict, StandardFonts } = require('pdf-lib');

const filename = path.resolve('src/lib/contractor-profile-export.ts');
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const mod = new Module(filename, module);
mod.paths = module.paths;
mod.require = name => name === 'react-native' ? { Platform: { OS: 'web' } } :
  name === '../services/data' ? {} :
  name === './support-banner' ? { loadSupportBanner: async () => fs.readFileSync('images/banner_formatcarta.png') } : require(name);
mod._compile(compiled, filename);

const contractor = {
  id: 1, fullName: 'María José Núñez', document: '123456789',
  birthDate: '1990-10-11', birthPlace: 'Bogotá', rh: 'O+', civilState: 'Soltera',
  phone: '3001234567', email: 'maria@example.com', residenceDepartment: 'Cundinamarca',
  city: 'Soacha', neighborhood: 'Centro', address: 'Calle 10 # 20-30', transport: 'Bus',
  emergencyContactName: 'Ana Núñez', emergencyContactRelationship: 'Madre',
  emergencyContactPhone: '3009876543', eps: 'Nueva EPS', arl: 'Sura', pensionFund: 'Colpensiones',
};

async function sourcePdf(title, pageCount) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const page = pdf.addPage([300 + i, 400 + i]);
    page.drawText(`${title} pagina ${i + 1}`, { x: 30, y: 300, font, size: 12 });
  }
  return pdf.save();
}

async function pageText(pdfjs, bytes, pageNumber) {
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
  const pdf = await task.promise;
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  const text = content.items.map(item => item.str).join(' ');
  await pdf.destroy();
  return text;
}

function hasBanner(page, pdf) {
  const objects = page.node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
  return !!objects?.entries().some(([, reference]) => {
    const image = pdf.context.lookup(reference);
    const dictionary = image.dict ?? image;
    return dictionary.lookup(PDFName.of('Width'))?.toString() === '2172'
      && dictionary.lookup(PDFName.of('Height'))?.toString() === '724';
  });
}

(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const banner = fs.readFileSync('images/banner_formatcarta.png');
  assert.equal(mod.exports.contractorProfileFileName(contractor), 'Perfil_123456789_Maria_Jose_Nunez.pdf');
  const profileOnly = await mod.exports.buildContractorProfilePdf(contractor, banner);
  const profilePdf = await PDFDocument.load(profileOnly);
  const profilePages = profilePdf.getPageCount();
  assert.equal(profilePages, 1);
  assert.deepEqual(profilePdf.getPages().map(page => hasBanner(page, profilePdf)),
    [true, ...Array(profilePages - 1).fill(false)]);
  const text = (await Promise.all(Array.from({ length: profilePages }, (_, i) => pageText(pdfjs, profileOnly, i + 1)))).join(' ');
  for (const value of ['PERFIL DEL CONTRATISTA', 'María José Núñez', 'Cédula de Ciudadanía', '123456789',
    'Información personal', 'Bogotá', 'Contacto', 'Seguridad Social', 'Nueva EPS', 'Sura', 'Colpensiones']) {
    assert(text.includes(value), `Falta ${value} en la ficha`);
  }
  for (const value of ['Estado civil', 'Soltera', 'Residencia', 'Contacto de emergencia', 'Ana Núñez', 'Cundinamarca', 'Soacha']) {
    assert(!text.includes(value), `Sobra ${value} en la ficha`);
  }

  const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
  const combined = await mod.exports.buildContractorProfilePdf(contractor, banner, { bytes: photo, type: 'png' }, [
    { typeName: 'Cédula', bytes: await sourcePdf('Cedula', 2) },
    { typeName: 'Certificado ARL', bytes: await sourcePdf('ARL', 1) },
  ]);
  const merged = await PDFDocument.load(combined);
  const combinedProfilePages = merged.getPageCount() - 3;
  assert.equal(combinedProfilePages, profilePages);
  assert.deepEqual(merged.getPages().map(page => hasBanner(page, merged)),
    [true, ...Array(merged.getPageCount() - 1).fill(false)]);
  assert((await pageText(pdfjs, combined, combinedProfilePages + 1)).includes('Cedula pagina 1'));
  assert((await pageText(pdfjs, combined, combinedProfilePages + 2)).includes('Cedula pagina 2'));
  assert((await pageText(pdfjs, combined, combinedProfilePages + 3)).includes('ARL pagina 1'));
  assert(!(await pageText(pdfjs, combined, combinedProfilePages + 1)).includes('DOCUMENTO ADJUNTO'));
  const longProfile = await mod.exports.buildContractorProfilePdf({
    ...contractor, birthPlace: 'Sector industrial '.repeat(180),
  }, banner);
  assert((await PDFDocument.load(longProfile)).getPageCount() > 1);
  await assert.rejects(
    mod.exports.buildContractorProfilePdf(contractor, banner, undefined, [{ typeName: 'ARL', bytes: new Uint8Array([1, 2, 3]) }]),
    /ARL.*dañado o protegido/,
  );
  if (process.argv.includes('--write-sample')) {
    const output = path.resolve('tmp/contractor-profile-sample.pdf');
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, combined);
    console.log(output);
  }
  console.log('PASS: ficha, foto, campos, anexos ordenados y PDF inválido');
})().catch(error => { console.error(error); process.exitCode = 1; });
