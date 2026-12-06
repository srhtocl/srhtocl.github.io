/**
 * @file home-backdrop.jsx
 * @description Ana sayfa arka planı: degrade zemin + bulanık, hareketli renk lekeleri.
 * Ana sayfa bölümünde ve tam ekran fotoğraf görüntüleyicide ortak kullanılır.
 *
 * @date 2026-12-07
 */

import React from 'react';
import PropTypes from 'prop-types';

const HomeBackdrop = ({ className = '', style }) => (
    <div
        aria-hidden="true"
        className={`overflow-hidden pointer-events-none bg-gradient-to-br from-slate-50 via-gray-100 to-slate-200 ${className}`}
        style={style}
    >
        <div className="absolute top-[-20%] left-[-10%] w-[70vw] h-[70vw] bg-slate-300 rounded-full mix-blend-multiply filter blur-[80px] opacity-20 animate-blob" />
        <div className="absolute top-[-20%] right-[-10%] w-[70vw] h-[70vw] bg-gray-300 rounded-full mix-blend-multiply filter blur-[80px] opacity-20 animate-blob animation-delay-2000" />
        <div className="absolute -bottom-[20%] left-[20%] w-[70vw] h-[70vw] bg-slate-200 rounded-full mix-blend-multiply filter blur-[80px] opacity-30 animate-blob animation-delay-4000" />
    </div>
);

HomeBackdrop.propTypes = {
    className: PropTypes.string,
    style: PropTypes.object
};

export default HomeBackdrop;
