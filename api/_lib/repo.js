/* =========================================================
   Repo: lee y escribe los archivos del sitio.
   - En Vercel: GitHub (@octokit/rest, GITHUB_TOKEN). Cada guardado es
     UN commit en la rama (JSON + fotos juntas), así Vercel hace un solo
     deploy por cambio.
   - En local (REPO_LOCAL=carpeta): escribe directo en esa carpeta.
   ========================================================= */
'use strict';

const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const REPO = process.env.GITHUB_REPO || 'AIMESSY17/DeptoBR';
const RAMA = process.env.GITHUB_BRANCH || 'main';
const LOCAL = process.env.REPO_LOCAL || '';

let _octokit = null;
async function octokit() {
  if (_octokit) return _octokit;
  if (!process.env.GITHUB_TOKEN) throw new Error('Falta GITHUB_TOKEN');
  const { Octokit } = await import('@octokit/rest');
  _octokit = new Octokit({ auth: process.env.GITHUB_TOKEN, userAgent: 'deptobr-admin' });
  return _octokit;
}
function partes() {
  const [owner, repo] = REPO.split('/');
  return { owner, repo };
}

/* ---------- Local ---------- */
const blobsLocales = new Map(); /* sha falso -> Buffer (solo en local) */
function rutaLocal(ruta) {
  const abs = path.resolve(LOCAL, ruta);
  if (!abs.startsWith(path.resolve(LOCAL) + path.sep)) throw new Error('Ruta inválida');
  return abs;
}

/* Sube una foto (o cualquier binario) sin hacer commit todavía.
   Devuelve un sha que después se usa en transaccion(). */
async function crearBlob(buffer) {
  if (LOCAL) {
    const sha = 'local-' + crypto.randomBytes(8).toString('hex');
    blobsLocales.set(sha, buffer);
    return sha;
  }
  const gh = await octokit();
  const r = await gh.git.createBlob({ ...partes(), content: buffer.toString('base64'), encoding: 'base64' });
  return r.data.sha;
}

/* Corre fn(leer) contra la última versión de la rama y guarda lo que
   devuelva en un solo commit. Si alguien guardó en el medio, reintenta.
   fn devuelve { mensaje, cambios: [{ ruta, contenido } | { ruta, sha } | { ruta, borrar: true }], resultado } */
async function transaccion(fn) {
  if (LOCAL) {
    const leer = async (ruta) => {
      try { return await fs.readFile(rutaLocal(ruta), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    };
    const out = await fn(leer);
    for (const c of out.cambios || []) {
      const abs = rutaLocal(c.ruta);
      if (c.borrar) { await fs.rm(abs, { force: true }).catch(() => {}); continue; }
      await fs.mkdir(path.dirname(abs), { recursive: true });
      if (c.sha) {
        const b = blobsLocales.get(c.sha);
        if (!b) throw new Error('Foto no encontrada, volvé a subirla');
        await fs.writeFile(abs, b);
      } else {
        await fs.writeFile(abs, c.contenido);
      }
    }
    return out.resultado;
  }

  const gh = await octokit();
  const p = partes();
  for (let intento = 0; intento < 3; intento++) {
    const ref = await gh.git.getRef({ ...p, ref: 'heads/' + RAMA });
    const base = ref.data.object.sha;
    const leer = async (ruta) => {
      try {
        const r = await gh.repos.getContent({ ...p, path: ruta, ref: base });
        if (r.data.content != null && r.data.encoding === 'base64' && r.data.content) return Buffer.from(r.data.content, 'base64').toString('utf8');
        /* archivos de más de 1 MB vienen sin contenido: se piden como blob */
        const b = await gh.git.getBlob({ ...p, file_sha: r.data.sha });
        return Buffer.from(b.data.content, 'base64').toString('utf8');
      } catch (e) { if (e.status === 404) return null; throw e; }
    };
    const out = await fn(leer);
    const cambios = out.cambios || [];
    if (!cambios.length) return out.resultado;
    const commitBase = await gh.git.getCommit({ ...p, commit_sha: base });
    const tree = cambios.map((c) => {
      if (c.borrar) return { path: c.ruta, mode: '100644', type: 'blob', sha: null };
      if (c.sha) return { path: c.ruta, mode: '100644', type: 'blob', sha: c.sha };
      return { path: c.ruta, mode: '100644', type: 'blob', content: c.contenido };
    });
    const nuevoTree = await gh.git.createTree({ ...p, base_tree: commitBase.data.tree.sha, tree });
    const commit = await gh.git.createCommit({ ...p, message: out.mensaje, tree: nuevoTree.data.sha, parents: [base] });
    try {
      await gh.git.updateRef({ ...p, ref: 'heads/' + RAMA, sha: commit.data.sha, force: false });
      return out.resultado;
    } catch (e) {
      if (e.status === 422 && intento < 2) continue; /* otro guardado se adelantó: rehacer sobre lo nuevo */
      throw e;
    }
  }
  throw new Error('No se pudo guardar');
}

async function leerSolo(ruta) {
  let txt = null;
  await transaccion(async (leer) => { txt = await leer(ruta); return { cambios: [] }; });
  return txt;
}

module.exports = { crearBlob, transaccion, leerSolo };
