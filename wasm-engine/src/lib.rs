// MUSE V6 portable simulation core; original equations and integration.
use std::f64::consts::PI;
#[derive(Clone, Copy)]
pub struct Design { pub model: usize, pub mass: f64, pub freq: f64, pub damping: f64, pub travel: f64 }
pub fn simulate(a: &[f64], d: Design) -> (f64,f64,f64,bool) {
    let dt = 0.005;
    let w = 2.0*PI*d.freq;
    let k = d.mass*w*w;
    let c = 2.0*d.damping*d.mass*w;
    let ce = c*0.5;
    let (mut x, mut v, mut energy, mut peak, mut elapsed) = (0.0_f64,0.0_f64,0.0_f64,0.0_f64,0.0_f64);
    for &acc in a {
        if !acc.is_finite() { x=0.0; v=0.0; continue; }
        for _ in 0..4 {
            let h=dt/4.0;
            let z=x/d.travel;
            let force=k*d.travel*match d.model {
                0=>z, 1=>z+2.0*z.powi(3), 2=>z-0.8*z.powi(3)+0.6*z.powi(5),
                3=>-z+4.0*z.powi(3), _=>-z+4.0*z.powi(3)+0.3*z.powi(2),
            };
            let dv=-acc-(force+c*v)/d.mass;
            v+=dv*h; x+=v*h;
            if !x.is_finite() || !v.is_finite() { return (0.0,0.0,peak,false); }
            peak=peak.max(x.abs());
            if peak>d.travel { return (0.0,0.0,peak,false); }
            energy+=ce*v*v*h; elapsed+=h;
        }
    }
    (energy/elapsed.max(dt)*1000.0,energy/3.6,peak*1000.0,true)
}
use wasm_bindgen::prelude::*;
#[wasm_bindgen]
pub fn run_design(a: &[f64], model: usize, mass: f64, freq: f64, damping: f64, travel: f64) -> Vec<f64> {
    if a.is_empty() || a.len()>720000 || !a.iter().any(|x|x.is_finite()) || model>4 || ![mass,freq,damping,travel].iter().all(|x|x.is_finite() && *x>0.0) { return vec![0.0,0.0,0.0,0.0]; }
    let (p,e,x,ok)=simulate(a,Design{model,mass,freq,damping,travel});
    vec![p,e,x,if ok {1.0} else {0.0}]
}
#[cfg(test)]
mod tests {
 use super::*;
 #[test] fn zero_input() { let r=simulate(&[0.0;1000],Design{model:0,mass:0.05,freq:3.0,damping:0.25,travel:0.05}); assert_eq!(r,(0.0,0.0,0.0,true)); }
}
