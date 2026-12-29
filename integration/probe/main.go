// Test-only CPA plugin. Compiled into a temporary integration directory, never
// released. No scheduler, database, or knowledge of the Pace API. The fixed
// request targets the synthetic C credential, not the top-tier recommendation.
package main

import "C"
import (
	abi "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi"
	wire "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2"
	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2/native"
	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
	"unsafe"
)

func dispatch(call *wire.Call) (*wire.Result, error) {
	switch call.Method() {
	case abi.MethodPluginRegister, abi.MethodPluginReconfigure:
		return &wire.Result{Data: struct {
			Schema   uint32       `json:"schema_version"`
			Metadata api.Metadata `json:"metadata"`
			Caps     struct {
				Management bool `json:"management_api"`
			} `json:"capabilities"`
		}{abi.SchemaVersion, api.Metadata{Name: "Synthetic pinned call", Version: "0.0.1", Author: "integration", GitHubRepository: "https://github.com/router-for-me/CLIProxyAPI"}, struct {
			Management bool `json:"management_api"`
		}{true}}}, nil
	case abi.MethodManagementRegister:
		return &wire.Result{Data: struct {
			Routes []api.ManagementRoute `json:"routes"`
		}{[]api.ManagementRoute{{Method: "POST", Path: "/plugins/pace-test-probe/run"}}}}, nil
	case abi.MethodManagementHandle:
		var in struct {
			Callback string `json:"host_callback_id"`
		}
		if err := call.Decode(&in); err != nil {
			return nil, err
		}
		req := struct {
			api.HostModelExecutionRequest
			Callback string `json:"host_callback_id"`
		}{api.HostModelExecutionRequest{EntryProtocol: "openai", ExitProtocol: "openai", ForcedProvider: "codex", AuthID: "c.json", Model: "gpt-5.6-sol", Body: []byte(`{"model":"gpt-5.6-sol","messages":[{"role":"user","content":"hi"}]}`)}, in.Callback}
		var out api.HostModelExecutionResponse
		err := call.HostClient().Do(abi.MethodHostModelExecute, req, &out, false)
		code := 200
		if err != nil || out.StatusCode != 200 {
			code = 502
		}
		return &wire.Result{Data: api.ManagementResponse{StatusCode: code, Body: []byte(`{}`)}}, nil
	}
	return nil, nil
}

//export cliproxy_plugin_init_v2
func cliproxy_plugin_init_v2(h, p unsafe.Pointer) C.int {
	return C.int(native.Init(h, p, dispatch, nil))
}
func main() {}
