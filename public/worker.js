// Demonstration: integrate a linear damped oscillator using RK4.
self.onmessage=({data})=>{
 const {id,frequency,damping}=data;
 const dt=0.002, steps=15000, k=(2*Math.PI*frequency)**2;
 let x=0,v=0,energy=0;
 const a=(t,x,v)=>Math.sin(2*Math.PI*2*t)-damping*v-k*x;
 for(let i=0;i<steps;i++){
 const t=i*dt;
 const p=v,q=a(t,x,v),r=v+dt*q/2,s=a(t+dt/2,x+dt*p/2,r),u=v+dt*s/2,w=a(t+dt/2,x+dt*r/2,u),z=v+dt*w,y=a(t+dt,x+dt*u,z);
 const nv=v+dt*(q+2*s+2*w+y)/6;
 x+=dt*(p+2*r+2*u+z)/6;
 energy+=damping*(v*v+nv*nv)*dt/2;v=nv;
 }
 self.postMessage({id,frequency,damping,energy});
};