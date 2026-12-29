// Codex Pace is a CPA binary ABI v2 plugin, not a standalone HTTP server.
package main

import "C"
import (
	"errors"
	"sync"
	"sync/atomic"
	"unsafe"

	abi "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi"
	wire "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2"
	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2/native"
	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
	"gopkg.in/yaml.v3"
)

var version = "0.1.0"

// Set via -X main.repository=https://github.com/<owner>/cpa-plugin-codex-pace for releases.
var repository = "https://github.com/Eazed-Yu/cpa-plugin-codex-pace"

type registration struct {
	Schema       uint32       `json:"schema_version"`
	Metadata     api.Metadata `json:"metadata"`
	Capabilities capabilities `json:"capabilities"`
}
type capabilities struct {
	Scheduler  bool `json:"scheduler"`
	Across     bool `json:"scheduler_across_priorities"`
	Advisor    bool `json:"session_binding_advisor"`
	Usage      bool `json:"usage_plugin"`
	Management bool `json:"management_api"`
}

func info(role string) registration {
	return registration{
		Schema: abi.SchemaVersion,
		Metadata: api.Metadata{
			Name: "Codex Pace", Version: version, Author: "Codex Pace contributors",
			GitHubRepository: repository,
			ConfigFields:     []api.ConfigField{{Name: "role", Type: api.ConfigFieldTypeEnum, Default: "scheduler", EnumValues: []string{"scheduler", "advisor"}, Description: "scheduler: bare selectors only · advisor: native session affinity only"}},
		},
		Capabilities: capabilities{Scheduler: role == "scheduler", Across: role == "scheduler", Advisor: role == "advisor", Usage: true, Management: true},
	}
}

type instance struct {
	mu      sync.Mutex
	current atomic.Pointer[engine]
}

func (p *instance) close() { p.mu.Lock(); defer p.mu.Unlock(); p.current.Swap(nil).stop() }
func (p *instance) configure(call *wire.Call) (registration, error) {
	var in struct {
		YAML   []byte `json:"config_yaml"`
		Schema uint32 `json:"schema_version"`
	}
	if err := call.Decode(&in); err != nil {
		return registration{}, err
	}
	var cfg struct {
		Role    string `yaml:"role"`
		Enabled *bool  `yaml:"enabled"`
		Config  struct {
			Role string `yaml:"role"`
		} `yaml:"config"`
	}
	if yaml.Unmarshal(in.YAML, &cfg) != nil || in.Schema < abi.SchemaVersion {
		return registration{}, errors.New("unsupported config or host schema")
	}
	if cfg.Role == "" {
		cfg.Role = cfg.Config.Role
	}
	if cfg.Role == "" {
		cfg.Role = "scheduler"
	}
	if cfg.Role != "advisor" && cfg.Role != "scheduler" {
		return registration{}, errors.New("unsupported role")
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	enabled := cfg.Enabled == nil || *cfg.Enabled
	if e := p.current.Load(); e != nil && (e.role != cfg.Role || !enabled || e.ctx.Err() != nil || e.db == nil) {
		p.current.Store(nil)
		e.stop()
	}
	if enabled && p.current.Load() == nil {
		p.current.Store(start(newGateway(call.HostClient()), cfg.Role, dataDir()))
	}
	return info(cfg.Role), nil
}
func (p *instance) dispatch(call *wire.Call) (out *wire.Result, err error) {
	method := call.Method()
	defer func() {
		if recover() != nil {
			if method == abi.MethodSchedulerPick {
				out = &wire.Result{Data: api.SchedulerPickResponse{}}
				err = nil
			} else {
				out = nil
				err = errors.New("pace callback failed")
			}
		}
	}()
	var data any
	e := p.current.Load()
	switch method {
	case abi.MethodPluginRegister, abi.MethodPluginReconfigure:
		data, err = p.configure(call)
	case abi.MethodPluginQuiesce, abi.MethodPluginShutdown:
		p.close()
	case abi.MethodSchedulerPick:
		var r api.SchedulerPickRequest
		data = api.SchedulerPickResponse{}
		if e != nil && call.Decode(&r) == nil {
			data = e.pick(&r)
		}
	case abi.MethodUsageHandle:
		var u api.UsageRecord
		if e != nil && call.Borrow(&u) == nil {
			e.usage(&u)
		}
	case abi.MethodManagementRegister:
		data = registerRoutes()
	case abi.MethodManagementHandle:
		var r api.ManagementRequest
		if err = call.Borrow(&r); err == nil {
			data = e.manage(r)
		}
	default:
		return nil, errors.New("unknown plugin method")
	}
	if err != nil {
		return nil, err
	}
	return &wire.Result{Data: data}, nil
}

//export cliproxy_plugin_init_v2
func cliproxy_plugin_init_v2(host, plugin unsafe.Pointer) C.int {
	p := new(instance)
	return C.int(native.Init(host, plugin, p.dispatch, p.close))
}
func main() {}
