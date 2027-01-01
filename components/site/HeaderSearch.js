'use client';

// Search box: opens https://aajteq.com/search?q=<words> (the website has no search page of its own).
import { useState } from 'react';
import { FiSearch } from 'react-icons/fi';
import { searchUrl } from '../../lib/config';
import s from './site.module.css';

export default function HeaderSearch({ newTab = false }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const term = q.trim().slice(0, 80);
    if (!term) return;
    if (newTab) window.open(searchUrl(term), '_blank', 'noopener');
    else window.location.href = searchUrl(term);
  };
  return (
    <>
      <button type="button" className={s.iconBtn} aria-label="Search" aria-expanded={open} onClick={() => setOpen((v) => !v)}><FiSearch size={21} /></button>
      {open && (
        <div className={s.searchBar}>
          <form className={`${s.container} ${s.searchForm}`} role="search" onSubmit={submit}>
            <label className={s.srOnly} htmlFor="site-search">Search products on AajTeq</label>
            <input id="site-search" className={s.input} type="search" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} autoFocus maxLength={80} enterKeyHint="search" />
            <button type="submit" className={s.btn}>Search</button>
          </form>
        </div>
      )}
    </>
  );
}
