import React from 'react';
import {Link} from 'react-router-dom';
import './brand.css';

export default function Brand(){return <Link className="brand manyam-brand" to="/" aria-label="Manyam SickleCare AI"><img className="manyam-brand-mark" src="/brand/manyam-emblem.webp" alt="" width="46" height="46"/><span className="manyam-brand-wordmark">Manyam<span className="brand-sub">SICKLECARE <b>AI</b></span></span></Link>}
