# /// script
# requires-python = ">=3.11"
# dependencies = ["a2a-sdk==1.4.1", "httpx"]
# ///
"""Compare A2A 1.0 guest searches against REST on a trusted ANF origin."""
import asyncio
import sys
from uuid import uuid4

import httpx
from a2a.client import ClientConfig, create_client
from a2a.types import Message, Part, Role, SendMessageRequest
from google.protobuf.json_format import MessageToDict


async def check(origin):
    async with httpx.AsyncClient(timeout=15) as http:
        client = await create_client(origin, ClientConfig(streaming=False, httpx_client=http))
        for query in ['*', 'tickets', 'تذاكر', 'zzunlistedfixturezz']:
            request = SendMessageRequest(message=Message(
                message_id=str(uuid4()), role=Role.ROLE_USER, parts=[Part(text=query)]))
            replies = [MessageToDict(event) async for event in client.send_message(request)]
            assert len(replies) == 1, replies
            data = replies[0]['message']['parts'][0]['data']
            expected = await http.post(origin+'/registry/v1/search', json={'query': query})
            assert data['ok'] and data == expected.raise_for_status().json(), data
            print(query, data['result']['total'])


if __name__ == '__main__':
    asyncio.run(check(sys.argv[1].rstrip('/')))
