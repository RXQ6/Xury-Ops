import {useEffect, useState} from 'react';
import {useQuery, useQueryClient} from '@tanstack/react-query';
import {getJson, requestJson} from '../../api/client';
import {agentShopPath, type Run, type Scenario} from '../../api/investigations';
import {acceptEvent} from '../../api/events';
import type {RunEvent} from '../../../../../packages/contracts/events';
export const api = '/api/v1/agent';
export const root = (shopId:string) => '/shops/'+shopId+'/agent';
export const time = (value:string) => new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
export const eventText:Record<RunEvent['type'],string> = {
  'run.started':'调查开始','plan.updated':'已生成计划','tool.started':'开始查询','tool.completed':'已取得数据',
  'tool.failed':'工具查询失败','message.delta':'更新摘要','approval.required':'等待人工审批','run.status':'更新任务状态',
  'report.ready':'报告已生成','run.finished':'任务已结束',
};

export function useRuns(shopId:string) {
  return useQuery({queryKey:['runs',shopId],queryFn:({signal})=>getJson<Run[]>(api+'/runs?shopId='+shopId,signal),
    refetchInterval:query=>query.state.data?.some(run=>run.status==='运行中')?1600:false});
}

export function startRequest(shopId:string, data:{scenario:Scenario;question:string;target?:string;period?:string;demoFailure?:boolean}, sessionId?:string) {
  return (async () => {
    const session=sessionId?{id:sessionId}:await requestJson<{id:string}>(api+'/sessions',{method:'POST',body:JSON.stringify({shopId})});
    return requestJson<{runId:string}>(api+'/sessions/'+session.id+'/runs',{method:'POST',body:JSON.stringify({...data,shopId})});
  })();
}

export function useStream(id:string,shopId:string,active:boolean,scoped=false): { events: RunEvent[]; connection: string } {
  const [snapshot,setSnapshot]=useState<{id:string;events:RunEvent[];connection:string}>();
  const client=useQueryClient();
  useEffect(()=>{
    if (!active) return;
    const controller = new AbortController();
    let source: EventSource | undefined;
    const updateConnection=(connection:string)=>setSnapshot(previous=>({id,events:previous?.id===id?previous.events:[],connection}));
    const runPath=(scoped?agentShopPath(shopId):api)+'/runs/'+id;
    function subscribe(after=0) {
      if (controller.signal.aborted) return;
      const stream = new EventSource(runPath+'/events'+(after?'?after='+after:''));
      source = stream;
      stream.onopen=()=>updateConnection('已连接');
      stream.onerror=()=>updateConnection(stream.readyState===EventSource.CLOSED?'连接已结束':'正在重连');
      stream.onmessage=message=>{
      let event:RunEvent;
      try {event=JSON.parse(message.data) as RunEvent;} catch {return;}
      if (!event || event.runId!==id || !Object.hasOwn(eventText,event.type)) return;
      setSnapshot(previous=>({
        id,events:acceptEvent(previous?.id===id?previous.events:[],id,event),
        connection:event.type==='run.finished'?'已接收':'已连接',
      }));
      if (event.type==='run.finished') {
        stream.close();
        void client.invalidateQueries({queryKey:['runs',shopId]});
        void client.invalidateQueries({queryKey:['chat-sessions',shopId]});
      }
      };
    }
    if (scoped) {
      void getJson<{run:Run;events:RunEvent[];lastSeq:number}>(runPath,controller.signal).then(data=>{
        if (controller.signal.aborted) return;
        setSnapshot({id,events:data.events,connection:data.run.status==='运行中'?'等待连接':'已接收'});
        if (data.run.status==='运行中') subscribe(data.lastSeq);
        else void client.invalidateQueries({queryKey:['runs',shopId]});
      }).catch(()=>{
        if (!controller.signal.aborted) subscribe();
      });
    } else subscribe();
    return ()=>{controller.abort();source?.close();};
  },[id,shopId,active,client,scoped]);
  return snapshot?.id===id?snapshot:{events:[],connection:'等待连接'};
}
