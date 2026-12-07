import React,{createContext,useContext,useEffect,useState,useRef} from 'react';
const StoreContext=createContext(null);
const DB='manyam-community-demo';
const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('items',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
export async function readItems(){const db=await open();return new Promise((resolve,reject)=>{const r=db.transaction('items').objectStore('items').getAll();r.onsuccess=()=>{resolve(r.result);db.close()};r.onerror=()=>{reject(r.error);db.close()}})}
export async function writeItem(bucket,value){if(!value.id)throw Error('Record ID required');const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('items','readwrite');const item={key:bucket+':'+value.id,bucket,value};tx.objectStore('items').put(item);tx.oncomplete=()=>{db.close();resolve(item)};tx.onerror=()=>{db.close();reject(tx.error)}})}
export async function deleteItem(bucket,id){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('items','readwrite');tx.objectStore('items').delete(bucket+':'+id);tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();reject(tx.error)}})}
export const demoId=prefix=>prefix+'-'+crypto.randomUUID();
export function CommunityProvider({children}){const[items,setItems]=useState([]),[ready,setReady]=useState(false),[error,setError]=useState(''),[offlineDemo,setOfflineDemo]=useState(false),[online,setOnline]=useState(navigator.onLine),[syncing,setSyncing]=useState(false);const lock=useRef(false);
 useEffect(()=>{let alive=true;readItems().then(rows=>{if(alive)setItems(rows)}).catch(()=>{if(alive)setError('Device storage is unavailable. Offline saving cannot be completed.')}).finally(()=>{if(alive)setReady(true)});const on=()=>setOnline(true),off=()=>setOnline(false);window.addEventListener('online',on);window.addEventListener('offline',off);return()=>{alive=false;window.removeEventListener('online',on);window.removeEventListener('offline',off)}},[]);
 const put=async(bucket,value)=>{try{const item=await writeItem(bucket,{...value,demo:true});setItems(old=>[...old.filter(x=>x.key!==item.key),item]);return item.value}catch(e){setError('Device storage is unavailable. Offline saving cannot be completed.');throw e}};
 const remove=async(bucket,id)=>{await deleteItem(bucket,id);setItems(old=>old.filter(x=>x.key!==bucket+':'+id))};
 const list=bucket=>items.filter(x=>x.bucket===bucket).map(x=>x.value);
 const pending=items.filter(x=>x.value.syncStatus==='pending').length;
 const retry=async()=>{if(lock.current||!online||offlineDemo)return false;lock.current=true;setSyncing(true);try{await new Promise(r=>setTimeout(r,450));for(const item of items.filter(x=>x.value.syncStatus==='pending'))await put(item.bucket,{...item.value,syncStatus:'demo-synced',syncedAt:new Date().toISOString()});return true}finally{lock.current=false;setSyncing(false)}};
 return <StoreContext.Provider value={{items,list,put,remove,ready,error,offline:!online||offlineDemo,offlineDemo,setOfflineDemo,pending,retry,syncing}}>{children}</StoreContext.Provider>
}
export const useCommunity=()=>useContext(StoreContext);
