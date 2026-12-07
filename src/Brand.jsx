import React from 'react';
import {Link} from 'react-router-dom';
import './brand.css';

export default function Brand(){return <Link className="brand manyam-brand" to="/" aria-label="Manyam SickleCare AI"><img className="manyam-brand-mark" src="/brand/manyam-emblem.webp" alt="" width="44" height="48"/><span className="manyam-brand-wordmark">Manyam<span className="brand-sub">SICKLECARE <b>AI</b></span></span></Link>}
