import { notFound } from 'next/navigation';

// The website has only a home page; every other path is a real 404 (app/not-found.js, in the store's theme).
export default function Rest() {
  notFound();
}
